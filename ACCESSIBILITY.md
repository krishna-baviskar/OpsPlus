# Accessibility statement

OpsPlus aims to keep incident management, authentication, documentation, and legal pages navigable and readable across devices, input methods, and color schemes.

## Accessibility practices implemented

- **Semantic structure**: Landmarks (`header`, `nav`, `main`, `aside`, `footer`), logical heading hierarchies, labeled form controls, and accessible tables with `<caption>` and `<th scope="col">`.
- **Keyboard support**: Keyboard-operable menus, dialogs, tabs, and accordions, `Escape` dismissal for modal dialogs and mobile navigation, skip-to-content links on the landing and legal pages, and visible `:focus-visible` focus indicators.
- **Status and error announcements**: Live regions (`role="status"` and `role="alert"`) for loading feedback, form validation, and error states, plus `aria-current`, `aria-expanded`, and `aria-pressed` state attributes.
- **Visual adaptability**: Light and dark themes using CSS custom properties, readable line lengths and spacing on legal pages, responsive layouts checked down to `320px` width, and `prefers-reduced-motion` support disabling non-essential transitions and animations.
- **Alternative media format**: The silent product tour video ([docs/opsplus-demo.mp4](docs/opsplus-demo.mp4)) is paired with a full text transcript ([docs/demo-transcript.md](docs/demo-transcript.md)).

## Automated testing status and limitations

Automated `axe-core` checks (targeting WCAG 2.0/2.1 Level A and AA tags) are run in headless Chrome across key public and workflow pages including `/`, `/privacy`, `/terms`, `/register`, and `/team`, with zero violations reported in those automated runs.

However, **automated checks do not establish full WCAG conformance**. Complete manual screen-reader testing (such as NVDA, JAWS, and VoiceOver), full keyboard-only regression audits across every authenticated workflow, and formal third-party accessibility certification have not been completed.

## Reporting an accessibility barrier

If you encounter an accessibility issue or need content in an alternative format, please contact:

- **Maintainer**: Krishna Baviskar
- **Email**: [krishnabaviskar40@gmail.com](mailto:krishnabaviskar40@gmail.com)
- **Public tracker (non-sensitive reports only)**: [Open an issue on GitHub](https://github.com/krishna-baviskar/OpsPlus/issues/new)

When reporting an issue, please include the page path, browser and assistive technology (if any), viewport size, theme (light or dark), and steps to reproduce. Do not include passwords, tokens, private links, or customer data.
