# Performance review

Production Vite output separates dashboard charts, explorer, detail and creation. The sign-in route avoids the chart library and form validation bundle. Inter is self-hosted and the canvas redraws on resize. Dashboard and detail queries start independently. Server pagination limits transfer size, and search waits 280–300 ms after typing. Query data is fresh for 15 seconds. Mutations invalidate workspace data. Only the infrastructure route polls.

The local Windows production build measured about 101 kB gzip for the entry script, 97 kB for the lazy dashboard, 39 kB for creation and under 4 kB each for the explorer and detail modules. These are compressed bundle sizes. Chrome CPU throttling was used for interaction checks. Production Core Web Vitals and Lighthouse scores remain unmeasured.
