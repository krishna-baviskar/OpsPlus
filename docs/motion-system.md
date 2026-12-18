# Motion system

The visual field draws on resize and fades in once. Press feedback takes 100 ms. Navigation and row feedback use 140 ms, confirmation and modal entry use 190 ms, and the drawer translates in over 240 ms. The timing family is defined in workspace.css. Dismissal is immediate so keyboard and pointer input can interrupt the entrance. CSS reduced motion removes transitions and animations.

Charts render authoritative values without interpolation. Confirmed status changes replace the badge and display a dismissible toast. The review prioritized keyboard interruption, stable row placement and avoiding motion on each table fetch. Sidebar labels reappear with a short entrance. The content grid switches widths immediately to avoid continuous layout work.
