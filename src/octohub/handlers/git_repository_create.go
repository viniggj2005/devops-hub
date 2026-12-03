package octohubHandler

import (
	"context"
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"docker-manager-go/src/appErrors"
	"docker-manager-go/src/processes"
	octohubDtos "docker-manager-go/src/octohub/dtos"
)

var repositoryNameRegex = regexp.MustCompile(`^[\w.-]+$`)

type githubOrganization struct {
	Login string `json:"login"`
}

type githubCreateRepositoryRequest struct {
	Name        string `json:"name"`
	Private     bool   `json:"private"`
	Description string `json:"description,omitempty"`
}

type githubAPIError struct {
	Message string `json:"message"`
	Errors  []struct {
		Message string `json:"message"`
	} `json:"errors"`
}

func validRepositoryName(name string) bool {
	return repositoryNameRegex.MatchString(name) && name != "." && name != ".."
}

func runGitIn(folder string, args ...string) error {
	return runGitInAs(folder, gitIdentity{}, args...)
}

func runGitInAs(folder string, identity gitIdentity, args ...string) error {
	command := processes.Command("git", append([]string{"-C", folder}, args...)...)
	if identityEnv := identity.env(); len(identityEnv) > 0 {
		command.Env = append(os.Environ(), identityEnv...)
	}
	out, err := command.CombinedOutput()
	if err != nil {
		return fmt.Errorf("git %s: %s", args[0], strings.TrimSpace(string(out)))
	}
	return nil
}

func (handlerStruct *RepositoryHandler) CreateRepository(ctx context.Context, token, parentFolder, name string, withReadme bool) (*octohubDtos.RepositoryDto, error) {
	userID, err := handlerStruct.userID(token)
	if err != nil {
		return nil, err
	}
	account, _, err := handlerStruct.githubScope(userID)
	if err != nil {
		return nil, err
	}

	name = strings.TrimSpace(name)
	if !validRepositoryName(name) {
		return nil, appErrors.New("octohub.invalidRepositoryName", "nome inválido: use apenas letras, números, '-', '_' e '.'")
	}
	if strings.TrimSpace(parentFolder) == "" {
		return nil, appErrors.New("octohub.destinationRequired", "escolha a pasta de destino")
	}
	destination := filepath.Join(parentFolder, name)
	if entries, err := os.ReadDir(destination); err == nil && len(entries) > 0 {
		return nil, appErrors.New("octohub.destinationNotEmpty", "a pasta {folder} já existe e não está vazia").With("folder", destination)
	}
	if err := os.MkdirAll(destination, 0o755); err != nil {
		return nil, appErrors.Wrap("octohub.createFolderFailed", "erro ao criar a pasta {folder}", err).With("folder", destination)
	}
	if err := runGitIn(destination, "init", "-b", "main"); err != nil {
		return nil, err
	}

	var commitErr error
	if withReadme {
		readme := filepath.Join(destination, "README.md")
		if err := os.WriteFile(readme, []byte("# "+name+"\n"), 0o644); err != nil {
			return nil, err
		}
		if commitErr = runGitIn(destination, "add", "README.md"); commitErr == nil {
			commitErr = runGitInAs(destination, accountIdentity(account), "commit", "-m", "Commit inicial")
		}
	}

	topLevel, err := gitTopLevel(destination)
	if err != nil {
		return nil, err
	}
	repository, err := handlerStruct.save(ctx, userID, account, topLevel)
	if err != nil {
		return nil, err
	}
	if commitErr != nil {
		return nil, appErrors.Wrap("octohub.initialCommitFailed", "repositório criado, mas o commit inicial falhou (configure user.name e user.email do git)", commitErr)
	}
	return repository, nil
}

func (handlerStruct *RepositoryHandler) ListGithubOwners(token string) ([]string, error) {
	userID, err := handlerStruct.userID(token)
	if err != nil {
		return nil, err
	}
	account, _, err := handlerStruct.githubScope(userID)
	if err != nil {
		return nil, err
	}
	if account == nil {
		return nil, appErrors.New("octohub.publishNeedsGithub", "conecte uma conta do GitHub para publicar o repositório")
	}

	var organizations []githubOrganization
	if err := getGithubAPI("https://api.github.com/user/orgs?per_page=100", account.Token.Plaintext, &organizations); err != nil {
		return nil, err
	}
	owners := []string{account.Login}
	for _, organization := range organizations {
		owners = append(owners, organization.Login)
	}
	return owners, nil
}

func (handlerStruct *RepositoryHandler) PublishRepository(ctx context.Context, token, owner, name, description string, private bool) (*octohubDtos.RepositoryDto, error) {
	userID, err := handlerStruct.userID(token)
	if err != nil {
		return nil, err
	}
	account, githubID, err := handlerStruct.githubScope(userID)
	if err != nil {
		return nil, err
	}
	if account == nil {
		return nil, appErrors.New("octohub.publishNeedsGithub", "conecte uma conta do GitHub para publicar o repositório")
	}

	name = strings.TrimSpace(name)
	if !validRepositoryName(name) {
		return nil, appErrors.New("octohub.invalidRepositoryName", "nome inválido: use apenas letras, números, '-', '_' e '.'")
	}
	repoPath := handlerStruct.gitHandler.repositoryPath(ctx)
	if repoPath == "" {
		return nil, errNoRepository
	}
	if originURL(repoPath) != "" {
		return nil, appErrors.New("octohub.originAlreadyExists", "este repositório já tem um remoto origin")
	}
	if _, err := handlerStruct.gitHandler.runGitCommand(ctx, []string{"rev-parse", "--verify", "HEAD"}); err != nil {
		return nil, appErrors.New("octohub.publishNeedsFirstCommit", "faça o primeiro commit antes de publicar o repositório")
	}

	repository, err := handlerStruct.findRepositoryByPath(userID, githubID, true, repoPath)
	if err != nil || repository.ID == 0 {
		return nil, appErrors.New("octohub.repositoryNotFound", "repositório não encontrado")
	}

	endpoint := "https://api.github.com/user/repos"
	if owner != "" && !strings.EqualFold(owner, account.Login) {
		endpoint = "https://api.github.com/orgs/" + url.PathEscape(owner) + "/repos"
	}
	var created githubRepository
	request := githubCreateRepositoryRequest{Name: name, Private: private, Description: strings.TrimSpace(description)}
	if err := postGithubAPI(endpoint, account.Token.Plaintext, request, &created); err != nil {
		return nil, err
	}

	if _, err := handlerStruct.gitHandler.runGitCommand(ctx, []string{"remote", "add", "origin", created.CloneURL}); err != nil {
		return nil, err
	}
	published, err := handlerStruct.open(ctx, &repository, account)
	if err != nil {
		return nil, err
	}
	if _, err := handlerStruct.gitHandler.runGitCommand(ctx, []string{"push", "-u", "origin", "HEAD"}); err != nil {
		return nil, appErrors.Wrap("octohub.publishPushFailed", "repositório {repository} criado no GitHub, mas o envio falhou", err).With("repository", created.FullName)
	}
	return published, nil
}

func postGithubAPI(endpoint, accessToken string, body, out any) error {
	payload, err := json.Marshal(body)
	if err != nil {
		return err
	}
	request, err := http.NewRequest(http.MethodPost, endpoint, bytes.NewReader(payload))
	if err != nil {
		return err
	}
	request.Header.Set("Authorization", "Bearer "+accessToken)
	request.Header.Set("Accept", "application/vnd.github+json")
	request.Header.Set("Content-Type", "application/json")

	response, err := http.DefaultClient.Do(request)
	if err != nil {
		return err
	}
	defer response.Body.Close()

	switch response.StatusCode {
	case http.StatusOK, http.StatusCreated:
		return json.NewDecoder(response.Body).Decode(out)
	case http.StatusUnauthorized:
		return appErrors.New("octohub.githubTokenInvalid", "token do GitHub inválido ou revogado, reconecte a conta")
	}

	var apiError githubAPIError
	json.NewDecoder(response.Body).Decode(&apiError)
	details := []string{}
	for _, detail := range apiError.Errors {
		if detail.Message != "" {
			details = append(details, detail.Message)
		}
	}
	if len(details) > 0 {
		return fmt.Errorf("github: %s", strings.Join(details, "; "))
	}
	if apiError.Message != "" {
		return fmt.Errorf("github: %s", apiError.Message)
	}
	return appErrors.New("octohub.githubStatus", "erro ao consultar o GitHub: status {status}").With("status", response.StatusCode)
}
