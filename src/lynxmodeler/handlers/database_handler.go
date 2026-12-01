package lynxmodelerHandlers

import (
	"context"
	"strings"
	"time"

	"docker-manager-go/src/appErrors"
	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
	lynxmodelerFunctions "docker-manager-go/src/lynxmodeler/functions"
	talpadbFunctions "docker-manager-go/src/talpadb/functions"
	talpadbHandlers "docker-manager-go/src/talpadb/handlers"
)

const databaseOperationTimeout = 3 * time.Minute

var (
	errConnectionsUnavailable = appErrors.New("lynxmodeler.connectionsUnavailable", "as conexões do TalpaDB não estão disponíveis")
	errConnectionDialect      = appErrors.New("lynxmodeler.connectionDialectMismatch", "o modelo é {model}, mas a conexão escolhida é {connection}")
	errEmptyScript            = appErrors.New("lynxmodeler.emptyScript", "não há comandos para executar")
)

var engineDialects = map[string]string{
	talpadbFunctions.EngineMysql:    lynxmodelerDtos.DialectMysql,
	talpadbFunctions.EngineOracle:   lynxmodelerDtos.DialectOracle,
	talpadbFunctions.EnginePostgres: lynxmodelerDtos.DialectPostgres,
}

type openedTarget struct {
	*talpadbHandlers.OpenedDatabase
	dialect string
}

func (handlerStruct *LynxModelerHandlerStruct) operationContext() (context.Context, context.CancelFunc) {
	baseContext := handlerStruct.context
	if baseContext == nil {
		baseContext = context.Background()
	}
	return context.WithTimeout(baseContext, databaseOperationTimeout)
}

func (handlerStruct *LynxModelerHandlerStruct) openTarget(ctx context.Context, token string, target lynxmodelerDtos.DatabaseTargetDto) (*openedTarget, error) {
	userID, err := handlerStruct.authenticate(token)
	if err != nil {
		return nil, err
	}
	if handlerStruct.connections == nil {
		return nil, errConnectionsUnavailable
	}
	opened, err := handlerStruct.connections.Open(ctx, userID, target.ConnectionID, target.Database)
	if err != nil {
		return nil, err
	}
	dialect, supported := engineDialects[opened.Engine.Name()]
	if !supported {
		_ = opened.DB.Close()
		return nil, appErrors.New("lynxmodeler.reverseUnsupported", "a engenharia reversa está disponível apenas para PostgreSQL, Oracle e MySQL/MariaDB (esta conexão é {engine})").With("engine", opened.Engine.Label())
	}
	return &openedTarget{OpenedDatabase: opened, dialect: dialect}, nil
}

func (handlerStruct *LynxModelerHandlerStruct) ListDatabaseSchemas(token string, target lynxmodelerDtos.DatabaseTargetDto) ([]string, error) {
	ctx, cancel := handlerStruct.operationContext()
	defer cancel()
	opened, err := handlerStruct.openTarget(ctx, token, target)
	if err != nil {
		return nil, err
	}
	defer opened.DB.Close()
	if opened.dialect == lynxmodelerDtos.DialectPostgres {
		return lynxmodelerFunctions.PostgresSchemas(ctx, opened.DB)
	}
	schema, err := opened.Engine.DefaultSchema(ctx, opened.DB)
	if err != nil {
		return nil, err
	}
	return []string{schema}, nil
}

func (handlerStruct *LynxModelerHandlerStruct) DiffWithDatabase(token string, current lynxmodelerDtos.ModelDto, target lynxmodelerDtos.DatabaseTargetDto, options lynxmodelerDtos.DatabaseDiffOptionsDto) (*lynxmodelerDtos.DatabaseDiffResultDto, error) {
	ctx, cancel := handlerStruct.operationContext()
	defer cancel()
	opened, err := handlerStruct.openTarget(ctx, token, target)
	if err != nil {
		return nil, err
	}
	defer opened.DB.Close()
	if opened.dialect != current.Dialect {
		return nil, errConnectionDialect.With("model", current.Dialect).With("connection", opened.Engine.Label())
	}
	schemas := target.Schemas
	if len(schemas) == 0 {
		schemas = lynxmodelerFunctions.DatabaseScopeSchemas(current)
	}
	databaseModel, reverseIssues, err := lynxmodelerFunctions.ReverseEngineer(ctx, opened.DB, opened.dialect, current.Name, schemas)
	if err != nil {
		return nil, err
	}
	aligned := lynxmodelerFunctions.AlignDatabaseModel(databaseModel, current, options)
	diff, err := lynxmodelerFunctions.DiffModels(aligned, current)
	if err != nil {
		return nil, err
	}
	return &lynxmodelerDtos.DatabaseDiffResultDto{
		Sql:     diff.Sql,
		Issues:  append(reverseIssues, diff.Issues...),
		Changes: diff.Changes,
		Schemas: schemas,
	}, nil
}

func (handlerStruct *LynxModelerHandlerStruct) ApplyToDatabase(token string, target lynxmodelerDtos.DatabaseTargetDto, script string) (*lynxmodelerDtos.ApplyResultDto, error) {
	ctx, cancel := handlerStruct.operationContext()
	defer cancel()
	opened, err := handlerStruct.openTarget(ctx, token, target)
	if err != nil {
		return nil, err
	}
	defer opened.DB.Close()
	statements := []string{}
	for _, statement := range opened.Engine.SplitStatements(script) {
		if text := strings.TrimSpace(statement.Text); text != "" && statement.Keyword != "" {
			statements = append(statements, text)
		}
	}
	if len(statements) == 0 {
		return nil, errEmptyScript
	}
	result := &lynxmodelerDtos.ApplyResultDto{Statements: len(statements)}
	if opened.dialect != lynxmodelerDtos.DialectPostgres {
		for _, statement := range statements {
			if _, err := opened.DB.ExecContext(ctx, statement); err != nil {
				result.Error, result.FailedSql = err.Error(), statement
				return result, nil
			}
			result.Executed++
		}
		return result, nil
	}
	result.Transactional = true
	transaction, err := opened.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	for _, statement := range statements {
		if _, err := transaction.ExecContext(ctx, statement); err != nil {
			_ = transaction.Rollback()
			result.Error, result.FailedSql, result.Executed = err.Error(), statement, 0
			return result, nil
		}
		result.Executed++
	}
	if err := transaction.Commit(); err != nil {
		result.Error, result.Executed = err.Error(), 0
	}
	return result, nil
}

func (handlerStruct *LynxModelerHandlerStruct) ImportFromDatabase(token string, target lynxmodelerDtos.DatabaseTargetDto) (*lynxmodelerDtos.ImportResultDto, error) {
	ctx, cancel := handlerStruct.operationContext()
	defer cancel()
	opened, err := handlerStruct.openTarget(ctx, token, target)
	if err != nil {
		return nil, err
	}
	defer opened.DB.Close()
	modelName := opened.Database
	if modelName == "" {
		modelName = "database"
	}
	model, issues, err := lynxmodelerFunctions.ReverseEngineer(ctx, opened.DB, opened.dialect, modelName, target.Schemas)
	if err != nil {
		return nil, err
	}
	return &lynxmodelerDtos.ImportResultDto{Model: model, Issues: issues}, nil
}
