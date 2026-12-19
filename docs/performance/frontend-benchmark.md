# Chrome release build

The production preview served the compiled UI on localhost:5198. Vite reported 100.74 kB gzip entry JavaScript, 7.13 kB CSS, 96.56 kB lazy dashboard, 38.74 kB creation, 3.13 kB detail, 2.74 kB reliability and 2.50 kB explorer. The sign-in canvas now uses device pixel ratio capped at two. At DPR 1 that allocates one quarter of the previous backing pixels. Monitoring refresh failures retain cached results with an explicit error and retry action.

Chrome observed LCP 536 ms, a maximum layout shift window of 0.0864 and longest observed interaction 232 ms. The observer uses a one-second shift gap and five-second maximum window. The interaction value is the longest individual Event Timing entry with an interaction ID during the scripted journey, which includes CPU throttling and viewport changes. Field INP, field percentiles and Lighthouse scores remain unmeasured. See [Web Vitals definitions](https://web.dev/articles/vitals).

Dashboard axe returned zero violations. Chrome completed keyboard search, interrupted drawer motion, reduced motion, responsive dashboard widths of 360–1440 pixels, and mobile explorer and monitoring width checks. Screen-reader testing, cross-browser testing and a complete WCAG audit remain pending.
