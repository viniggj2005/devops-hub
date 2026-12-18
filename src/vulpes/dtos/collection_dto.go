package vulpesDtos

const (
	ProtocolSse       = "sse"
	ProtocolHttp      = "http"
	ProtocolGrpc      = "grpc"
	ProtocolMqtt      = "mqtt"
	ProtocolSocketIo  = "socketio"
	ProtocolWebSocket = "websocket"
)

const (
	ItemKindFolder  = "folder"
	ItemKindRequest = "request"
)

const (
	AuthJwt     = "jwt"
	AuthNone    = "none"
	AuthAwsV4   = "awsv4"
	AuthBasic   = "basic"
	AuthOAuth2  = "oauth2"
	AuthApiKey  = "apikey"
	AuthBearer  = "bearer"
	AuthDigest  = "digest"
	AuthInherit = "inherit"
)

const (
	GrantPassword          = "password"
	GrantClientCredentials = "client_credentials"
)

const (
	ClientAuthBody   = "body"
	ClientAuthHeader = "header"
)

const (
	BodyNone       = "none"
	BodyRaw        = "raw"
	BodyBinary     = "binary"
	BodyGraphql    = "graphql"
	BodyFormData   = "formdata"
	BodyUrlEncoded = "urlencoded"
)

const (
	DescriptorReflection = "reflection"
	DescriptorProtoFiles = "proto"
)

const (
	ExportFormatPostman  = "postman"
	ExportFormatInsomnia = "insomnia"
)

type KeyValueDto struct {
	Key         string `json:"key"`
	Value       string `json:"value"`
	Enabled     bool   `json:"enabled"`
	Description string `json:"description"`
}

type VariableDto struct {
	Key     string `json:"key"`
	Value   string `json:"value"`
	Secret  bool   `json:"secret"`
	Enabled bool   `json:"enabled"`
}

type FormFieldDto struct {
	Key         string `json:"key"`
	Kind        string `json:"kind"`
	Value       string `json:"value"`
	Enabled     bool   `json:"enabled"`
	FilePath    string `json:"filePath"`
	ContentType string `json:"contentType"`
}

type AuthDto struct {
	Key          string `json:"key"`
	Type         string `json:"type"`
	Token        string `json:"token"`
	Value        string `json:"value"`
	Scope        string `json:"scope"`
	Region       string `json:"region"`
	Secret       string `json:"secret"`
	Payload      string `json:"payload"`
	Service      string `json:"service"`
	ClientId     string `json:"clientId"`
	Location     string `json:"location"`
	Username     string `json:"username"`
	Password     string `json:"password"`
	TokenUrl     string `json:"tokenUrl"`
	GrantType    string `json:"grantType"`
	AccessKey    string `json:"accessKey"`
	Algorithm    string `json:"algorithm"`
	SecretKey    string `json:"secretKey"`
	ClientAuth   string `json:"clientAuth"`
	ClientSecret string `json:"clientSecret"`
	SessionToken string `json:"sessionToken"`
}

type HttpBodyDto struct {
	Raw              string         `json:"raw"`
	Mode             string         `json:"mode"`
	Language         string         `json:"language"`
	FormData         []FormFieldDto `json:"formData"`
	BinaryPath       string         `json:"binaryPath"`
	UrlEncoded       []KeyValueDto  `json:"urlEncoded"`
	GraphqlQuery     string         `json:"graphqlQuery"`
	GraphqlVariables string         `json:"graphqlVariables"`
}

type HttpSettingsDto struct {
	TimeoutMs        int64 `json:"timeoutMs"`
	SkipTlsVerify    bool  `json:"skipTlsVerify"`
	DisableRedirects bool  `json:"disableRedirects"`
}

type HttpRequestDto struct {
	Url           string          `json:"url"`
	Body          HttpBodyDto     `json:"body"`
	Method        string          `json:"method"`
	Params        []KeyValueDto   `json:"params"`
	Headers       []KeyValueDto   `json:"headers"`
	Settings      HttpSettingsDto `json:"settings"`
	PathVariables []KeyValueDto   `json:"pathVariables"`
}

type GrpcRequestDto struct {
	Url              string        `json:"url"`
	Method           string        `json:"method"`
	UseTls           bool          `json:"useTls"`
	Message          string        `json:"message"`
	Metadata         []KeyValueDto `json:"metadata"`
	TimeoutMs        int64         `json:"timeoutMs"`
	SkipTlsVerify    bool          `json:"skipTlsVerify"`
	ProtoFiles       []string      `json:"protoFiles"`
	ImportPaths      []string      `json:"importPaths"`
	DescriptorSource string        `json:"descriptorSource"`
}

type WebSocketRequestDto struct {
	Url           string        `json:"url"`
	Params        []KeyValueDto `json:"params"`
	Headers       []KeyValueDto `json:"headers"`
	Message       string        `json:"message"`
	MessageKind   string        `json:"messageKind"`
	Subprotocols  []string      `json:"subprotocols"`
	SkipTlsVerify bool          `json:"skipTlsVerify"`
}

type SocketIoRequestDto struct {
	Url           string        `json:"url"`
	Path          string        `json:"path"`
	Event         string        `json:"event"`
	Params        []KeyValueDto `json:"params"`
	Headers       []KeyValueDto `json:"headers"`
	Version       string        `json:"version"`
	WithAck       bool          `json:"withAck"`
	Arguments     []string      `json:"arguments"`
	Namespace     string        `json:"namespace"`
	HandshakeAuth string        `json:"handshakeAuth"`
	SkipTlsVerify bool          `json:"skipTlsVerify"`
}

type MqttSubscriptionDto struct {
	Qos     int    `json:"qos"`
	Topic   string `json:"topic"`
	Enabled bool   `json:"enabled"`
}

type MqttRequestDto struct {
	Qos           int                   `json:"qos"`
	Url           string                `json:"url"`
	Topic         string                `json:"topic"`
	Retain        bool                  `json:"retain"`
	WillQos       int                   `json:"willQos"`
	Message       string                `json:"message"`
	ClientID      string                `json:"clientId"`
	Username      string                `json:"username"`
	Password      string                `json:"password"`
	WillTopic     string                `json:"willTopic"`
	WillRetain    bool                  `json:"willRetain"`
	MessageKind   string                `json:"messageKind"`
	WillMessage   string                `json:"willMessage"`
	CleanSession  bool                  `json:"cleanSession"`
	KeepAliveSec  int                   `json:"keepAliveSec"`
	SkipTlsVerify bool                  `json:"skipTlsVerify"`
	Subscriptions []MqttSubscriptionDto `json:"subscriptions"`
}

type SseRequestDto struct {
	Url           string        `json:"url"`
	Body          string        `json:"body"`
	Method        string        `json:"method"`
	Params        []KeyValueDto `json:"params"`
	Headers       []KeyValueDto `json:"headers"`
	LastEventId   string        `json:"lastEventId"`
	SkipTlsVerify bool          `json:"skipTlsVerify"`
}

type RequestDto struct {
	Sse       *SseRequestDto       `json:"sse,omitempty"`
	Auth      AuthDto              `json:"auth"`
	Http      *HttpRequestDto      `json:"http,omitempty"`
	Grpc      *GrpcRequestDto      `json:"grpc,omitempty"`
	Mqtt      *MqttRequestDto      `json:"mqtt,omitempty"`
	Protocol  string               `json:"protocol"`
	SocketIo  *SocketIoRequestDto  `json:"socketIo,omitempty"`
	WebSocket *WebSocketRequestDto `json:"webSocket,omitempty"`
}

type ScriptDto struct {
	Listen string `json:"listen"`
	Source string `json:"source"`
}

type CollectionItemDto struct {
	ID          string              `json:"id"`
	Kind        string              `json:"kind"`
	Name        string              `json:"name"`
	Auth        *AuthDto            `json:"auth,omitempty"`
	Request     *RequestDto         `json:"request,omitempty"`
	Scripts     []ScriptDto         `json:"scripts"`
	Children    []CollectionItemDto `json:"children"`
	Description string              `json:"description"`
}

type CollectionContentDto struct {
	Auth              AuthDto             `json:"auth"`
	Items             []CollectionItemDto `json:"items"`
	Cookies           []CookieDto         `json:"cookies"`
	Scripts           []ScriptDto         `json:"scripts"`
	Variables         []VariableDto       `json:"variables"`
	Description       string              `json:"description"`
	CaCertificatePath string              `json:"caCertificatePath"`
}

type CollectionDto struct {
	ID                uint                `json:"id"`
	Name              string              `json:"name"`
	Auth              AuthDto             `json:"auth"`
	Items             []CollectionItemDto `json:"items"`
	Cookies           []CookieDto         `json:"cookies"`
	Scripts           []ScriptDto         `json:"scripts"`
	Variables         []VariableDto       `json:"variables"`
	Description       string              `json:"description"`
	CaCertificatePath string              `json:"caCertificatePath"`
}

type CollectionInputDto struct {
	Name              string        `json:"name"`
	Auth              AuthDto       `json:"auth"`
	Variables         []VariableDto `json:"variables"`
	Description       string        `json:"description"`
	CaCertificatePath string        `json:"caCertificatePath"`
}

type ItemMutationResultDto struct {
	ItemID     string        `json:"itemId"`
	Collection CollectionDto `json:"collection"`
}

type MoveItemInputDto struct {
	ItemID             string `json:"itemId"`
	TargetIndex        int    `json:"targetIndex"`
	CollectionID       uint   `json:"collectionId"`
	TargetParentID     string `json:"targetParentId"`
	TargetCollectionID uint   `json:"targetCollectionId"`
}
