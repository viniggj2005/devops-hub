package talpadbHandlers

import (
	"context"
	"database/sql"

	_ "github.com/jackc/pgx/v5/stdlib"

	talpadbEngines "docker-manager-go/src/talpadb/engines"
)

type ConnectionResolver struct {
	talpadb *TalpadbHandlerStruct
}

type OpenedDatabase struct {
	DB       *sql.DB
	Engine   talpadbEngines.Engine
	Database string
}

func NewConnectionResolver(talpadbHandler *TalpadbHandlerStruct) *ConnectionResolver {
	return &ConnectionResolver{talpadb: talpadbHandler}
}

func (resolver *ConnectionResolver) Open(ctx context.Context, userID uint, connectionID uint, database string) (*OpenedDatabase, error) {
	connection, err := resolver.talpadb.findConnection(userID, connectionID)
	if err != nil {
		return nil, err
	}
	engine, err := talpadbEngines.ForName(connectionEngine(connection))
	if err != nil {
		return nil, err
	}
	params := connectionParams(connection, database)
	opened, err := openGenericDatabase(ctx, engine, params)
	if err != nil {
		return nil, err
	}
	opened.SetMaxOpenConns(1)
	return &OpenedDatabase{DB: opened, Engine: engine, Database: params.Database}, nil
}
