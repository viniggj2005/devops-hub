package octohubHandler

import (
	"context"
	"testing"

	"docker-manager-go/src/models"
)

func TestAccountIdentityUsesGithubNoreplyEmail(test *testing.T) {
	named := accountIdentity(&models.GithubAccountModel{GithubID: 42, Login: "octocat", Name: "Mona Lisa"})
	if named.name != "Mona Lisa" || named.email != "42+octocat@users.noreply.github.com" {
		test.Fatalf("unexpected identity for named account: %+v", named)
	}

	unnamed := accountIdentity(&models.GithubAccountModel{GithubID: 42, Login: "octocat", Name: "  "})
	if unnamed.name != "octocat" {
		test.Fatalf("expected login as fallback name, got %q", unnamed.name)
	}

	if identity := accountIdentity(nil); identity.env() != nil {
		test.Fatalf("expected no identity env without an account, got %v", identity.env())
	}
}

func TestCommitUsesActiveAccountOverRepositoryConfig(test *testing.T) {
	repositoryPath := test.TempDir()
	gitOutput(test, repositoryPath, "init")
	gitOutput(test, repositoryPath, "config", "user.name", "Wrong Account")
	gitOutput(test, repositoryPath, "config", "user.email", "wrong@example.com")

	identity := accountIdentity(&models.GithubAccountModel{GithubID: 42, Login: "octocat", Name: "Mona Lisa"})
	gitHandler := NewGitHandler("")
	gitHandler.appContext = context.Background()
	gitHandler.setRepository(context.Background(), repositoryPath, gitAuth{identity: identity})

	if _, err := gitHandler.runGitCommandWithInput(context.Background(), []string{"commit", "--allow-empty", "-F", "-"}, "identity check"); err != nil {
		test.Fatalf("unexpected error committing: %v", err)
	}

	author := gitOutput(test, repositoryPath, "log", "-1", "--format=%an <%ae>|%cn <%ce>")
	expected := "Mona Lisa <42+octocat@users.noreply.github.com>"
	if author != expected+"|"+expected {
		test.Fatalf("expected commit by the active account, got %q", author)
	}
}
