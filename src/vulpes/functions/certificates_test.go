package vulpesFunctions

import (
	"testing"
	"encoding/pem"
	"net/http/httptest"
)

func TestTrustedCertificatePoolAcceptsPemAndDer(test *testing.T) {
	server := httptest.NewTLSServer(nil)
	defer server.Close()
	derContent := server.Certificate().Raw
	pemContent := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: derContent})

	for name, content := range map[string][]byte{"pem": pemContent, "der": derContent} {
		if _, err := TrustedCertificatePool(content); err != nil {
			test.Fatalf("expected %s certificate to be accepted, got %v", name, err)
		}
	}
	if _, err := TrustedCertificatePool([]byte("not a certificate")); err == nil {
		test.Fatal("expected invalid content to be rejected")
	}
}
