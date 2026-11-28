package octohubHandler

import (
	"os"
	"errors"
	"context"
	"testing"
	"path/filepath"
	"docker-manager-go/src/appErrors"
	octohubStructs "docker-manager-go/src/octohub/structs"
)

func expectErrorCode(test *testing.T, err error, expectedCode string) {
	test.Helper()
	var appError *appErrors.AppError
	if !errors.As(err, &appError) || appError.Code != expectedCode {
		test.Fatalf("expected error code %s, got %v", expectedCode, err)
	}
}

func commitFile(test *testing.T, commitsHandler *GitCommitsHandler, repoPath string, fileName string) {
	test.Helper()
	if err := os.WriteFile(filepath.Join(repoPath, fileName), []byte(fileName+"\n"), 0o644); err != nil {
		test.Fatalf("unexpected error writing %s: %v", fileName, err)
	}
	request := octohubStructs.CommitRequest{
		Summary: "Add " + fileName,
		Files:   []octohubStructs.CommitFileSelection{{FileName: fileName, Kind: octohubStructs.FileKindUntracked, All: true}},
	}
	if _, err := commitsHandler.Commit(context.Background(), request); err != nil {
		test.Fatalf("unexpected error committing %s: %v", fileName, err)
	}
}

func TestDeleteBranchRequiresMergeOrForce(test *testing.T) {
	_, repositoryHandler, _, branchHandler, commitsHandler, token := setupOctohubIntegration(test)
	createdRepo, err := repositoryHandler.CreateRepository(context.Background(), token, test.TempDir(), "delete-repo", false)
	if err != nil {
		test.Fatalf("unexpected error creating repository: %v", err)
	}
	configureGitUser(test, createdRepo.Path)
	commitFile(test, commitsHandler, createdRepo.Path, "base.txt")

	if err := branchHandler.CreateAndCheckoutBranch(context.Background(), "experiment"); err != nil {
		test.Fatalf("unexpected error creating branch: %v", err)
	}
	commitFile(test, commitsHandler, createdRepo.Path, "experiment.txt")

	expectErrorCode(test, branchHandler.DeleteBranch(context.Background(), "experiment", false), "octohub.deleteCurrentBranch")
	expectErrorCode(test, branchHandler.DeleteBranch(context.Background(), "--force", false), "octohub.invalidBranch")

	if err := branchHandler.ChangeBranch(context.Background(), "main", false, false); err != nil {
		test.Fatalf("unexpected error switching to main: %v", err)
	}
	expectErrorCode(test, branchHandler.DeleteBranch(context.Background(), "experiment", false), "octohub.branchNotMerged")

	if err := branchHandler.DeleteBranch(context.Background(), "experiment", true); err != nil {
		test.Fatalf("unexpected error force deleting branch: %v", err)
	}
	branches, err := branchHandler.ListBranches(context.Background())
	if err != nil {
		test.Fatalf("unexpected error listing branches: %v", err)
	}
	for _, branch := range branches {
		if branch.Name == "experiment" {
			test.Fatalf("expected experiment branch to be deleted, got %+v", branches)
		}
	}
}
