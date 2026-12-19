# Worker recovery

A claim expires after 30 seconds. The conditional update requires its unique token, unexpired deadline and enabled service. A pending result blocks a new claim until processing completes. Unexpected duplicate-key failures propagate unless the matching signal or active episode exists. Worker retries use exponential delays capped at 30 seconds plus less than 500 ms jitter. The next successful cycle resets the failure count. Signals interrupt sleep and prevent the next probe. A supervisor handles startup failures.

Integration coverage forced lease expiry, recreated processing with pending work, ran twenty concurrent drains and verified one canonical incident. Two worker loops processed twelve delayed synthetic timeouts with peak concurrency two. The browser outage test separately confirmed heartbeat recovery. Full process termination at every write boundary remains unverified.
