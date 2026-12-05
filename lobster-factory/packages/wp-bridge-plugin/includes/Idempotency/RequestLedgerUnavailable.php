<?php
/**
 * The request ledger could not be read or written; idempotency cannot be proven, so the write is refused.
 *
 * @package AwareWave\WpBridge\Idempotency
 */

namespace AwareWave\WpBridge\Idempotency;

final class RequestLedgerUnavailable extends \RuntimeException {
}
