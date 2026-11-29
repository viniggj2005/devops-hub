package models

import "time"

type MachinePathModel struct {
	ID          uint      `gorm:"primarykey"`
	Kind        string    `gorm:"not null;uniqueIndex:idx_machine_path"`
	Path        string    `gorm:"not null"`
	User        UserModel `gorm:"constraint:OnUpdate:CASCADE,OnDelete:CASCADE;"`
	UserID      uint      `gorm:"not null;uniqueIndex:idx_machine_path"`
	ObjectID    uint      `gorm:"not null;uniqueIndex:idx_machine_path"`
	MachineID   string    `gorm:"not null;uniqueIndex:idx_machine_path"`
	UpdatedAt   time.Time
	MachineName string
}
