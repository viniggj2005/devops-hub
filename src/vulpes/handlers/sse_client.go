package vulpesHandlers

import (
	"bufio"
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"docker-manager-go/src/appErrors"
	vulpesDtos "docker-manager-go/src/vulpes/dtos"
	vulpesFunctions "docker-manager-go/src/vulpes/functions"
)

type sseSession struct {
	emit           func(vulpesDtos.RealtimeEventDto)
	cancel         context.CancelFunc
	closeOnce      sync.Once
	closedByClient atomic.Bool
}

func sseEndpoint(rawUrl string, params []vulpesDtos.KeyValueDto, authQuery []vulpesDtos.HeaderDto) (string, error) {
	endpoint, err := vulpesFunctions.NormalizeUrl(rawUrl, "http")
	if err != nil {
		return "", err
	}
	scheme, _, _ := strings.Cut(endpoint, "://")
	lowerScheme := strings.ToLower(scheme)
	if lowerScheme != "http" && lowerScheme != "https" {
		return "", appErrors.New("vulpes.unsupportedSseScheme", "protocolo \"{scheme}\" não suportado; use http:// ou https://").With("scheme", scheme)
	}
	queryEntries := make([]vulpesDtos.HeaderDto, 0, len(params)+len(authQuery))
	for _, param := range params {
		if param.Enabled && param.Key != "" {
			queryEntries = append(queryEntries, vulpesDtos.HeaderDto{Key: param.Key, Value: param.Value})
		}
	}
	queryEntries = append(queryEntries, authQuery...)
	return vulpesFunctions.AppendQuery(endpoint, queryEntries), nil
}

func (handlerStruct *VulpesClientHandlerStruct) ConnectSse(callContext context.Context, token string, sessionID string, input vulpesDtos.ExecutionInputDto) (*vulpesDtos.ConnectionResultDto, error) {
	plan, err := handlerStruct.prepareExecution(callContext, token, input)
	if err != nil {
		return nil, err
	}
	if plan.request.Sse == nil {
		return nil, appErrors.New("vulpes.requestNotSse", "a requisição não é SSE")
	}
	sseRequest := plan.resolver.ResolveSseRequest(*plan.request.Sse)
	if err := plan.resolver.TakeError(); err != nil {
		return nil, err
	}
	authEntries := vulpesFunctions.BuildAuthEntries(plan.auth)
	endpoint, err := sseEndpoint(sseRequest.Url, sseRequest.Params, authEntries.Query)
	if err != nil {
		return nil, err
	}

	key, windowName := handlerStruct.sessionKey(callContext, sessionID)
	emit := handlerStruct.eventEmitter(windowName, sessionID)
	emit(vulpesDtos.RealtimeEventDto{Kind: vulpesDtos.RealtimeConnecting, Data: endpoint, Direction: vulpesDtos.DirectionSystem})

	sessionContext, cancel := context.WithCancel(handlerStruct.baseContext())
	stopCallerCancel := context.AfterFunc(callContext, cancel)
	dialTimer := time.AfterFunc(dialTimeout, cancel)

	method := strings.ToUpper(strings.TrimSpace(sseRequest.Method))
	if method != http.MethodPost {
		method = http.MethodGet
	}
	var bodyReader io.Reader
	if method == http.MethodPost && sseRequest.Body != "" {
		bodyReader = strings.NewReader(sseRequest.Body)
	}
	httpRequest, err := http.NewRequestWithContext(sessionContext, method, endpoint, bodyReader)
	if err != nil {
		dialTimer.Stop()
		stopCallerCancel()
		cancel()
		return nil, appErrors.Wrap("vulpes.invalidUrl", "URL inválida", err)
	}

	headers := requestHeaders(sseRequest.Headers, authEntries)
	if headers.Get("Accept") == "" {
		headers.Set("Accept", "text/event-stream")
	}
	if headers.Get("Cache-Control") == "" {
		headers.Set("Cache-Control", "no-cache")
	}
	if headers.Get("User-Agent") == "" {
		headers.Set("User-Agent", vulpesFunctions.DefaultUserAgent)
	}
	if trimmedLastID := strings.TrimSpace(sseRequest.LastEventId); trimmedLastID != "" && headers.Get("Last-Event-ID") == "" {
		headers.Set("Last-Event-ID", trimmedLastID)
	}
	if bodyReader != nil && headers.Get("Content-Type") == "" {
		headers.Set("Content-Type", "application/json")
	}
	httpRequest.Header = headers

	client := &http.Client{
		Jar:       plan.httpCookieJar(),
		Transport: handlerStruct.httpTransports.pick(plan.trust, sseRequest.SkipTlsVerify),
	}
	if plan.auth.Type == vulpesDtos.AuthDigest {
		client.Transport = digestTransport{base: client.Transport, username: plan.auth.Username, password: plan.auth.Password}
	}

	response, err := client.Do(httpRequest)
	dialTimer.Stop()
	stopCallerCancel()
	collectionCookies := handlerStruct.persistReceivedCookies(plan)
	if err != nil {
		cancel()
		return nil, describeRequestError(err, callContext)
	}
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		_ = response.Body.Close()
		cancel()
		return nil, appErrors.New("vulpes.sseRefused", "o servidor recusou a conexão com {status}").With("status", response.Status)
	}

	session := &sseSession{emit: emit, cancel: cancel}
	handlerStruct.registerSession(key, session)
	emit(vulpesDtos.RealtimeEventDto{
		Kind:      vulpesDtos.RealtimeConnected,
		Data:      endpoint,
		Event:     response.Status,
		Direction: vulpesDtos.DirectionSystem,
	})
	go session.read(response.Body, func() { handlerStruct.forgetSession(key, session) })
	return &vulpesDtos.ConnectionResultDto{CollectionCookies: collectionCookies}, nil
}

func (session *sseSession) read(body io.ReadCloser, onFinish func()) {
	defer func() {
		onFinish()
		session.cancel()
		_ = body.Close()
	}()

	err := readSseEvents(body, func(eventName string, data string) {
		session.emit(vulpesDtos.RealtimeEventDto{
			Kind:      vulpesDtos.RealtimeMessage,
			Event:     eventName,
			Data:      data,
			Direction: vulpesDtos.DirectionIncoming,
			SizeBytes: len(data),
		})
	})

	if session.closedByClient.Load() {
		session.emit(systemEvent(vulpesDtos.RealtimeClosed, appErrors.New("vulpes.realtimeDisconnected", "Desconectado")))
		return
	}
	if err == nil || errors.Is(err, io.EOF) {
		session.emit(systemEvent(vulpesDtos.RealtimeClosed, appErrors.New("vulpes.sseStreamEnded", "Stream encerrado pelo servidor")))
		return
	}
	session.emit(errorEvent(err))
	session.emit(systemEvent(vulpesDtos.RealtimeClosed, appErrors.New("vulpes.realtimeConnectionLost", "Conexão perdida")))
}

func (session *sseSession) close() {
	session.closeOnce.Do(func() {
		session.closedByClient.Store(true)
		session.cancel()
	})
}

func readSseEvents(reader io.Reader, onEvent func(eventName string, data string)) error {
	buffered := bufio.NewReader(reader)
	var eventName string
	var dataLines []string
	var hasData bool

	dispatch := func() {
		if !hasData && eventName == "" {
			return
		}
		name := eventName
		if name == "" {
			name = "message"
		}
		onEvent(name, strings.Join(dataLines, "\n"))
		eventName = ""
		dataLines = dataLines[:0]
		hasData = false
	}

	for {
		line, err := buffered.ReadString('\n')
		trimmedLine := strings.TrimRight(line, "\r\n")
		if line != "" || err == nil {
			if trimmedLine == "" {
				dispatch()
			} else if !strings.HasPrefix(trimmedLine, ":") {
				field, value, hasColon := strings.Cut(trimmedLine, ":")
				if hasColon && strings.HasPrefix(value, " ") {
					value = value[1:]
				}
				switch field {
				case "event":
					eventName = value
				case "data":
					dataLines = append(dataLines, value)
					hasData = true
				case "id", "retry":
					
				}
			}
		}
		if err != nil {
			if errors.Is(err, io.EOF) {
				dispatch()
				return nil
			}
			return err
		}
	}
}
