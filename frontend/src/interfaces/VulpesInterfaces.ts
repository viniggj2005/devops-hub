import type { SplitLayout } from './SplitInterfaces';
import type { LocalizedPayload } from '../features/i18n/TranslateError';

export type ItemKind = 'folder' | 'request';

export type FormFieldKind = 'text' | 'file';

export type ApiKeyLocation = 'header' | 'query';

export type SocketIoVersion = 'v2' | 'v3' | 'v4';

export type BodyEncoding = 'text' | 'base64';

export type ExportFormat = 'postman' | 'insomnia';

export type CookieSameSite = '' | 'Lax' | 'Strict' | 'None';

export type DescriptorSource = 'reflection' | 'proto';

export type MqttQos = 0 | 1 | 2;

export type WebSocketMessageKind = 'text' | 'json' | 'binary';

export type VulpesProtocol = 'http' | 'grpc' | 'websocket' | 'socketio' | 'mqtt' | 'sse';

export type RealtimeDirection = 'incoming' | 'outgoing' | 'system';

export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'closed';

export type AuthType = 'inherit' | 'none' | 'bearer' | 'basic' | 'apikey' | 'digest' | 'oauth2' | 'jwt' | 'awsv4';

export type OAuth2GrantType = 'client_credentials' | 'password';

export type OAuth2ClientAuth = 'header' | 'body';

export type JwtAlgorithm = 'HS256' | 'HS384' | 'HS512';

export type RawLanguage = 'json' | 'text' | 'xml' | 'html' | 'javascript';

export type BodyMode = 'none' | 'raw' | 'urlencoded' | 'formdata' | 'binary' | 'graphql';

export type RealtimeKind = 'connecting' | 'connected' | 'message' | 'metadata' | 'ack' | 'error' | 'closed';

export interface KeyValue {
  key: string;
  value: string;
  enabled: boolean;
  description: string;
}

export interface Variable {
  key: string;
  value: string;
  secret: boolean;
  enabled: boolean;
}

export interface FormField {
  key: string;
  value: string;
  enabled: boolean;
  filePath: string;
  kind: FormFieldKind;
  contentType: string;
}

export interface Auth {
  key: string;
  type: AuthType;
  token: string;
  value: string;
  scope: string;
  region: string;
  secret: string;
  payload: string;
  service: string;
  clientId: string;
  location: string;
  username: string;
  password: string;
  tokenUrl: string;
  accessKey: string;
  secretKey: string;
  algorithm: JwtAlgorithm;
  grantType: OAuth2GrantType;
  clientAuth: OAuth2ClientAuth;
  clientSecret: string;
  sessionToken: string;
}

export interface HttpBody {
  raw: string;
  mode: BodyMode;
  binaryPath: string;
  language: RawLanguage;
  formData: FormField[];
  urlEncoded: KeyValue[];
  graphqlQuery: string;
  graphqlVariables: string;
}

export interface HttpSettings {
  timeoutMs: number;
  skipTlsVerify: boolean;
  disableRedirects: boolean;
}

export interface HttpRequest {
  url: string;
  body: HttpBody;
  method: string;
  params: KeyValue[];
  headers: KeyValue[];
  settings: HttpSettings;
  pathVariables: KeyValue[];
}

export interface GrpcRequest {
  url: string;
  method: string;
  useTls: boolean;
  message: string;
  timeoutMs: number;
  metadata: KeyValue[];
  protoFiles: string[];
  importPaths: string[];
  skipTlsVerify: boolean;
  descriptorSource: DescriptorSource;
}

export interface WebSocketRequest {
  url: string;
  message: string;
  params: KeyValue[];
  headers: KeyValue[];
  subprotocols: string[];
  skipTlsVerify: boolean;
  messageKind: WebSocketMessageKind;
}

export interface SocketIoRequest {
  url: string;
  path: string;
  event: string;
  withAck: boolean;
  params: KeyValue[];
  headers: KeyValue[];
  namespace: string;
  arguments: string[];
  version: SocketIoVersion;
  handshakeAuth: string;
  skipTlsVerify: boolean;
}

export interface MqttSubscription {
  qos: MqttQos;
  topic: string;
  enabled: boolean;
}

export interface MqttRequest {
  qos: MqttQos;
  url: string;
  topic: string;
  retain: boolean;
  willQos: MqttQos;
  message: string;
  clientId: string;
  username: string;
  password: string;
  willTopic: string;
  willRetain: boolean;
  willMessage: string;
  cleanSession: boolean;
  keepAliveSec: number;
  skipTlsVerify: boolean;
  messageKind: WebSocketMessageKind;
  subscriptions: MqttSubscription[];
}

export interface SseRequest {
  url: string;
  body: string;
  method: string;
  params: KeyValue[];
  headers: KeyValue[];
  lastEventId: string;
  skipTlsVerify: boolean;
}

export interface VulpesRequest {
  auth: Auth;
  protocol: VulpesProtocol;
  sse?: SseRequest | null;
  http?: HttpRequest | null;
  grpc?: GrpcRequest | null;
  mqtt?: MqttRequest | null;
  socketIo?: SocketIoRequest | null;
  webSocket?: WebSocketRequest | null;
}

export interface Script {
  listen: string;
  source: string;
}

export interface CollectionItem {
  id: string;
  name: string;
  kind: ItemKind;
  scripts: Script[];
  auth?: Auth | null;
  description: string;
  children: CollectionItem[];
  request?: VulpesRequest | null;
}

export interface Collection {
  id: number;
  auth: Auth;
  name: string;
  cookies: Cookie[];
  scripts: Script[];
  description: string;
  variables: Variable[];
  items: CollectionItem[];
  caCertificatePath: string;
}

export interface CollectionInput {
  auth: Auth;
  name: string;
  description: string;
  variables: Variable[];
  caCertificatePath: string;
}

export interface ItemMutationResult {
  itemId: string;
  collection: Collection;
}

export interface MoveItemInput {
  itemId: string;
  targetIndex: number;
  collectionId: number;
  targetParentId: string;
  targetCollectionId: number;
}

export interface Environment {
  id: number;
  name: string;
  variables: Variable[];
}

export interface EnvironmentInput {
  name: string;
  variables: Variable[];
}

export interface ImportResult {
  warnings: string[];
  collections: Collection[];
  environments: Environment[];
}

export interface ExportResult {
  path: string;
  warnings: string[];
}

export interface ExecutionScope {
  itemId: string;
  collectionId: number;
  environmentId: number;
}

export interface ExecutionInput {
  scope: ExecutionScope;
  request: VulpesRequest;
}

export interface HeaderEntry {
  key: string;
  value: string;
}

export interface Cookie {
  name: string;
  path: string;
  value: string;
  domain: string;
  secure: boolean;
  expires: string;
  hostOnly: boolean;
  httpOnly: boolean;
  sameSite: CookieSameSite;
}

export interface ConnectionResult {
  collectionCookies: Cookie[] | null;
}

export interface ResponseTimings {
  dnsMs: number;
  tlsMs: number;
  waitMs: number;
  totalMs: number;
  connectMs: number;
  downloadMs: number;
}

export interface HttpResponse {
  url: string;
  body: string;
  status: string;
  method: string;
  protocol: string;
  sizeBytes: number;
  truncated: boolean;
  statusCode: number;
  contentType: string;
  headers: HeaderEntry[];
  cookies: Cookie[];
  timings: ResponseTimings;
  bodyEncoding: BodyEncoding;
  requestHeaders: HeaderEntry[];
  collectionCookies: Cookie[] | null;
}

export interface GrpcMethod {
  name: string;
  fullName: string;
  inputType: string;
  outputType: string;
  exampleMessage: string;
  clientStreaming: boolean;
  serverStreaming: boolean;
}

export interface GrpcService {
  name: string;
  methods: GrpcMethod[];
}

export interface GrpcResponse {
  code: string;
  message: string;
  statusCode: number;
  durationMs: number;
  headers: HeaderEntry[];
  statusMessage: string;
  trailers: HeaderEntry[];
}

export interface RealtimeEvent {
  data: string;
  ackId: number;
  event: string;
  hasAck: boolean;
  kind: RealtimeKind;
  message?: LocalizedPayload | null;
  sizeBytes: number;
  timestamp: number;
  encoding: BodyEncoding;
  direction: RealtimeDirection;
}

export interface LoggedRealtimeEvent extends RealtimeEvent {
  sequence: number;
}

export interface RequestTab {
  id: string;
  name: string;
  kind: 'request';
  dirty: boolean;
  itemId: string | null;
  request: VulpesRequest;
  collectionId: number | null;
}

export interface CookiesTab {
  id: string;
  kind: 'cookies';
  collectionId: number | null;
}

export interface RunnerTab {
  id: string;
  kind: 'runner';
  folderId: string | null;
  collectionId: number | null;
}

export type WorkspaceTab = RequestTab | CookiesTab | RunnerTab;

export interface TabGroup {
  id: string;
  paneIds: string[];
  layout: SplitLayout;
  focusedPaneId: string;
}

export interface TabRuntime {
  running: boolean;
  error: string | null;
  connection: ConnectionStatus;
  events: LoggedRealtimeEvent[];
  httpResponse: HttpResponse | null;
  grpcResponse: GrpcResponse | null;
  grpcServices: GrpcService[] | null;
}
