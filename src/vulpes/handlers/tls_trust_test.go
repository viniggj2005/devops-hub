package vulpesHandlers

import (
	"os"
	"context"
	"testing"
	"net/http"
	"encoding/pem"
	"path/filepath"
	"net/http/httptest"
	vulpesDtos "docker-manager-go/src/vulpes/dtos"
	vulpesFunctions "docker-manager-go/src/vulpes/functions"
)

func writeServerCertificate(test *testing.T, server *httptest.Server) string {
	test.Helper()
	certificatePath := filepath.Join(test.TempDir(), "ca.pem")
	encoded := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: server.Certificate().Raw})
	if err := os.WriteFile(certificatePath, encoded, 0o600); err != nil {
		test.Fatalf("unexpected error writing certificate: %v", err)
	}
	return certificatePath
}

func sendInCollection(environment testEnvironment, collectionID uint, url string) (*vulpesDtos.HttpResponseDto, error) {
	request := vulpesFunctions.NewRequest(vulpesDtos.ProtocolHttp)
	request.Http.Url = url
	input := vulpesDtos.ExecutionInputDto{Scope: vulpesDtos.ExecutionScopeDto{CollectionID: collectionID}, Request: request}
	return environment.client.SendHttpRequest(context.Background(), environment.token, input)
}

func TestCollectionCaCertificateTrustsServer(test *testing.T) {
	environment := setupVulpesTest(test)
	server := httptest.NewTLSServer(http.HandlerFunc(func(writer http.ResponseWriter, _ *http.Request) {
		writer.WriteHeader(http.StatusNoContent)
	}))
	defer server.Close()

	collection, err := environment.vulpes.CreateCollection(environment.token, vulpesDtos.CollectionInputDto{Name: "TLS"})
	if err != nil {
		test.Fatalf("unexpected error creating collection: %v", err)
	}
	if _, err := sendInCollection(environment, collection.ID, server.URL); err == nil {
		test.Fatal("expected untrusted certificate error without CA")
	}

	input := vulpesDtos.CollectionInputDto{Name: "TLS", CaCertificatePath: writeServerCertificate(test, server)}
	updated, err := environment.vulpes.UpdateCollection(environment.token, collection.ID, input)
	if err != nil {
		test.Fatalf("unexpected error updating collection: %v", err)
	}
	if updated.CaCertificatePath != input.CaCertificatePath {
		test.Fatalf("expected CA path to be stored, got %q", updated.CaCertificatePath)
	}
	response, err := sendInCollection(environment, collection.ID, server.URL)
	if err != nil {
		test.Fatalf("expected request to succeed with CA, got %v", err)
	}
	if response.StatusCode != http.StatusNoContent {
		test.Fatalf("unexpected status %d", response.StatusCode)
	}
}

func TestCollectionCaCertificateReportsInvalidFile(test *testing.T) {
	environment := setupVulpesTest(test)
	invalidPath := filepath.Join(test.TempDir(), "invalid.pem")
	if err := os.WriteFile(invalidPath, []byte("not a certificate"), 0o600); err != nil {
		test.Fatalf("unexpected error writing file: %v", err)
	}
	collection, err := environment.vulpes.CreateCollection(environment.token, vulpesDtos.CollectionInputDto{Name: "TLS", CaCertificatePath: invalidPath})
	if err != nil {
		test.Fatalf("unexpected error creating collection: %v", err)
	}
	if _, err := sendInCollection(environment, collection.ID, "https://example.invalid"); err == nil {
		test.Fatal("expected invalid CA certificate error")
	}

	missingPath := filepath.Join(test.TempDir(), "missing.pem")
	if _, err := environment.vulpes.UpdateCollection(environment.token, collection.ID, vulpesDtos.CollectionInputDto{Name: "TLS", CaCertificatePath: missingPath}); err != nil {
		test.Fatalf("unexpected error updating collection: %v", err)
	}
	if _, err := sendInCollection(environment, collection.ID, "https://example.invalid"); err == nil {
		test.Fatal("expected unreadable CA certificate error")
	}
}
