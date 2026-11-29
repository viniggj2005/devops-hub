package models

import "time"

type LynxModelerRecentModel struct {
	ID       uint      `gorm:"primarykey"`
	Name     string    `gorm:"not null"`
	User     UserModel `gorm:"constraint:OnUpdate:CASCADE,OnDelete:CASCADE;"`
	UserID   uint      `gorm:"not null;uniqueIndex:idx_lynxmodeler_recent"`
	Dialect  string    `gorm:"not null"`
	FilePath string    `gorm:"not null;uniqueIndex:idx_lynxmodeler_recent"`
	OpenedAt time.Time `gorm:"not null;index"`
}
