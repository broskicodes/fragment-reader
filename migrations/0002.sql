-- Author's local calendar day. NULL for pre-date clients until reconciled.
ALTER TABLE fragments ADD COLUMN writtenOn TEXT;
