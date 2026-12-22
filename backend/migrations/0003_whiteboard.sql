-- Allow the drawing whiteboard file type. Safe to run on every start.
ALTER TABLE documents DROP CONSTRAINT IF EXISTS documents_type_check;
ALTER TABLE documents ADD CONSTRAINT documents_type_check
    CHECK (type IN ('doc', 'sheet', 'board', 'whiteboard'));
