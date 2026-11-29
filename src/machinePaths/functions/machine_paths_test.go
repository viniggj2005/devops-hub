package machinePathsFunctions

import (
	"os"
	"path/filepath"
	"testing"
)

func TestTranslateHomePathFromAnotherUser(test *testing.T) {
	home := test.TempDir()
	target := filepath.Join(home, "Documents", "repositorio")
	if err := os.MkdirAll(target, 0o755); err != nil {
		test.Fatal(err)
	}
	translated := translateHomePathFrom(`C:\Users\outra-pessoa\Documents\repositorio`, home)
	if translated != target {
		test.Fatalf("expected %q, got %q", target, translated)
	}
}

func TestTranslateHomePathOneDriveVariant(test *testing.T) {
	home := test.TempDir()
	target := filepath.Join(home, "OneDrive - Empresa", "Desktop", "projeto")
	if err := os.MkdirAll(target, 0o755); err != nil {
		test.Fatal(err)
	}
	translated := translateHomePathFrom(`C:\Users\vinig\OneDrive\Desktop\projeto`, home)
	if translated != target {
		test.Fatalf("expected %q, got %q", target, translated)
	}
}

func TestTranslateHomePathMissingFolder(test *testing.T) {
	home := test.TempDir()
	if translated := translateHomePathFrom(`C:\Users\vinig\Documents\nao-existe`, home); translated != "" {
		test.Fatalf("expected no translation, got %q", translated)
	}
}

func TestTranslateHomePathOutsideHome(test *testing.T) {
	home := test.TempDir()
	if translated := translateHomePathFrom(`D:\projetos\repositorio`, home); translated != "" {
		test.Fatalf("paths outside a user folder must not be translated, got %q", translated)
	}
}
