USE cinema_booking;

-- Safe to run on an existing database; it creates the decision table if absent.
CREATE TABLE IF NOT EXISTS refund_decisions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  payment_id BIGINT UNSIGNED NOT NULL,
  decision ENUM('approved', 'declined') NOT NULL,
  decided_by_user_id BIGINT UNSIGNED NULL,
  note VARCHAR(500) NULL,
  decided_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_refund_decision_payment (payment_id),
  CONSTRAINT fk_refund_decision_payment FOREIGN KEY (payment_id)
    REFERENCES payments(id) ON DELETE CASCADE,
  CONSTRAINT fk_refund_decision_user FOREIGN KEY (decided_by_user_id)
    REFERENCES users(id) ON DELETE SET NULL
);
