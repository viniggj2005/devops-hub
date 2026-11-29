package models

import "time"

type LynxModelerFolderModel struct {
	ID      uint      `gorm:"primarykey"`
	User    UserModel `gorm:"constraint:OnUpdate:CASCADE,OnDelete:CASCADE;"`
	Path    string    `gorm:"not null;uniqueIndex:idx_lynxmodeler_folder"`
	UserID  uint      `gorm:"not null;uniqueIndex:idx_lynxmodeler_folder"`
	AddedAt time.Time `gorm:"not null"`
}
