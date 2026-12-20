-- Universe AI 5.2.0 performance diagnostics metadata.
-- Apply once after 0003_performance_metrics.sql.
-- Stores operational metadata only; never prompts, answers, profile IDs, or secrets.
ALTER TABLE performance_metrics ADD COLUMN prompt_chars INTEGER NOT NULL DEFAULT 0;
ALTER TABLE performance_metrics ADD COLUMN history_messages INTEGER NOT NULL DEFAULT 0;
ALTER TABLE performance_metrics ADD COLUMN task_type TEXT NOT NULL DEFAULT 'unknown';
ALTER TABLE performance_metrics ADD COLUMN task_complexity TEXT NOT NULL DEFAULT 'unknown';
ALTER TABLE performance_metrics ADD COLUMN output_token_budget INTEGER NOT NULL DEFAULT 0;
ALTER TABLE performance_metrics ADD COLUMN prompt_token_count INTEGER;
ALTER TABLE performance_metrics ADD COLUMN candidates_token_count INTEGER;
ALTER TABLE performance_metrics ADD COLUMN total_token_count INTEGER;
ALTER TABLE performance_metrics ADD COLUMN model TEXT NOT NULL DEFAULT 'unknown';

CREATE INDEX IF NOT EXISTS idx_performance_metrics_task_created
ON performance_metrics(task_type, created_at DESC);
