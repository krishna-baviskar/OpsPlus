# Database review

The release runner calls explain with executionStats on the isolated database. The filtered NEW incident list ordered by creation time and ID returned ten rows after ten keys and ten documents. Service history ordered by time returned nine rows after nine keys and nine documents. Both winning plans included IXSCAN and reported zero whole milliseconds on the small fixture. See [MongoDB query analysis](https://www.mongodb.com/docs/manual/administration/analyzing-mongodb-performance/).

The notification feed now has a user/time index alongside the user/read/time index. Worker reconciliation fetches only the actor references, lifecycle fields and event metadata it uses. The batch size is 50. The driver caps each pool at 20 with two simultaneous connection creations, a four-second wait queue and 60-second idle expiry. Budget across API and worker replicas. The full reconciliation sweep and deep offset pagination still require large-scale testing.
