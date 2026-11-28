package vulpesHandlers

import (
	"os"
	"sync"
	"strings"
	"net/http"
	"crypto/tls"
	"crypto/x509"
	"crypto/sha256"
	"encoding/hex"
	"docker-manager-go/src/appErrors"
	vulpesDtos "docker-manager-go/src/vulpes/dtos"
	vulpesFunctions "docker-manager-go/src/vulpes/functions"
)

const maxCachedTransports = 16

type tlsTrust struct {
	rootCAs     *x509.CertPool
	fingerprint string
}

func loadTlsTrust(path string) (tlsTrust, error) {
	path = strings.TrimSpace(path)
	if path == "" {
		return tlsTrust{}, nil
	}
	content, err := os.ReadFile(path)
	if err != nil {
		return tlsTrust{}, appErrors.Wrap("vulpes.caCertificateUnreadable", "não foi possível ler o certificado de CA \"{path}\"", err).With("path", path)
	}
	pool, err := vulpesFunctions.TrustedCertificatePool(content)
	if err != nil {
		return tlsTrust{}, err
	}
	digest := sha256.Sum256(content)
	return tlsTrust{rootCAs: pool, fingerprint: hex.EncodeToString(digest[:])}, nil
}

func (trust tlsTrust) config(skipVerify bool) *tls.Config {
	if skipVerify {
		return &tls.Config{InsecureSkipVerify: true}
	}
	return &tls.Config{RootCAs: trust.rootCAs}
}

type transportKey struct {
	skipVerify  bool
	fingerprint string
}

type transportCache struct {
	mutex      sync.Mutex
	allowHttp2 bool
	transports map[transportKey]*http.Transport
}

func newTransportCache(allowHttp2 bool) *transportCache {
	return &transportCache{allowHttp2: allowHttp2, transports: map[transportKey]*http.Transport{}}
}

func (cache *transportCache) pick(trust tlsTrust, skipVerify bool) *http.Transport {
	key := transportKey{skipVerify: skipVerify}
	if !skipVerify {
		key.fingerprint = trust.fingerprint
	}

	cache.mutex.Lock()
	defer cache.mutex.Unlock()
	if transport, found := cache.transports[key]; found {
		return transport
	}
	if len(cache.transports) >= maxCachedTransports {
		cache.closeIdleLocked()
		cache.transports = map[transportKey]*http.Transport{}
	}
	transport := cache.build(trust.config(skipVerify))
	cache.transports[key] = transport
	return transport
}

func (cache *transportCache) build(tlsConfig *tls.Config) *http.Transport {
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.TLSClientConfig = tlsConfig
	if !cache.allowHttp2 {
		transport.ForceAttemptHTTP2 = false
		transport.TLSNextProto = map[string]func(string, *tls.Conn) http.RoundTripper{}
	}
	return transport
}

func (cache *transportCache) closeIdleConnections() {
	cache.mutex.Lock()
	defer cache.mutex.Unlock()
	cache.closeIdleLocked()
}

func (cache *transportCache) closeIdleLocked() {
	for _, transport := range cache.transports {
		transport.CloseIdleConnections()
	}
}

func collectionTrust(resolver *vulpesFunctions.VariableResolver, content *vulpesDtos.CollectionContentDto) (tlsTrust, error) {
	if content == nil || strings.TrimSpace(content.CaCertificatePath) == "" {
		return tlsTrust{}, nil
	}
	path := resolver.Resolve(content.CaCertificatePath)
	if err := resolver.TakeError(); err != nil {
		return tlsTrust{}, err
	}
	return loadTlsTrust(path)
}
