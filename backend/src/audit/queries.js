export const AUDIT_QUERIES = {
  INSERT: `
    INSERT INTO audit_logs (
      audit_log_id, actor_user_id, actor_username, actor_role,
      method, path, status_code, ip_address, user_agent, created_at
    ) VALUES (
      @audit_log_id, @actor_user_id, @actor_username, @actor_role,
      @method, @path, @status_code, @ip_address, @user_agent, @created_at
    )
  `,
  LIST: `
    SELECT
      audit_log_id, actor_user_id, actor_username, actor_role,
      method, path, status_code, ip_address, user_agent, created_at
    FROM audit_logs
    ORDER BY created_at DESC, audit_log_id DESC
    LIMIT ? OFFSET ?
  `,
  COUNT: "SELECT COUNT(*) AS total FROM audit_logs"
};
