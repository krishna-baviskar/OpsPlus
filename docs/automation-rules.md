# Routing rules

Monitoring registration records a service type, environment, criticality and optional owner group. The owner group wins. APIs fall back to Backend and websites to Web operations. Creation records the decision under MONITOR_DOWN. Later human assignment takes precedence. The read-only routing page describes these rules.

Production uses impact 1 with urgency 1 for critical services and 2 otherwise. Staging uses 2 and 2. Development uses 3 and 2. The shared matrix returns P1 through P4 respectively.
