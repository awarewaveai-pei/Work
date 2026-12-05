<?php
/**
 * Thrown by an EventLog when its storage cannot be read or written. A write route that cannot record refuses to write.
 *
 * @package AwareWave\WpBridge\Events
 */

namespace AwareWave\WpBridge\Events;

final class EventLogUnavailable extends \RuntimeException {
}
