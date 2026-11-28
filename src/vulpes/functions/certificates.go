package vulpesFunctions

import (
	"crypto/x509"
	"docker-manager-go/src/appErrors"
)

var errInvalidCaCertificate = appErrors.New("vulpes.invalidCaCertificate", "o arquivo de CA não contém nenhum certificado válido (PEM ou DER)")

func TrustedCertificatePool(content []byte) (*x509.CertPool, error) {
	pool, err := x509.SystemCertPool()
	if err != nil || pool == nil {
		pool = x509.NewCertPool()
	}
	if pool.AppendCertsFromPEM(content) {
		return pool, nil
	}
	certificates, err := x509.ParseCertificates(content)
	if err != nil || len(certificates) == 0 {
		return nil, errInvalidCaCertificate
	}
	for _, certificate := range certificates {
		pool.AddCert(certificate)
	}
	return pool, nil
}
