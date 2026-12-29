# TanStack Start with React

Start with the existing Vite site. Keep its routes, page components and server rendering. This example assumes a site served at `/` and an unused `/admin` path. Use the instructions bundled with the installed version.

## First prove the save through admin

1. Preserve the existing heading. For hard-coded text, move it to `content/home.json` as `{"title":"Hello world!"}`, using the actual words. Keep the file outside the public directory.
2. Import `{ auxiliary }` from `vite-plugin-auxiliary` in the Vite config. Add this to the existing plugins array alongside Start and React.

```ts
auxiliary({
  admin: true,
  types: true,
  pages: {
    '/': {
      file: 'content/home.json',
      fields: { title: { type: 'text', label: 'Heading', required: true } },
    },
  },
})
```

3. Follow [TypeScript templates](../../../../README.md#typescript-templates) to prepare declarations. Keep the existing `vite/client` reference for CSS imports and `import.meta.env`. Import `{ ContentProvider, usePage }` from `'virtual:aux/react'` in `src/routes/index.tsx`. Wrap the existing page in the route component.

```tsx
function HomeRoute() {
  return <ContentProvider path="/"><Home /></ContentProvider>
}

function Home() {
  const home = usePage('/')
  return <h1>{home.title}</h1>
}
```

Keep your original HTML, styles and other components. The provider belongs above the component that calls the hook.

4. Restart the dev server. Open `/admin`, edit Home under Pages, save, then check both the open home page and the HTML returned by a fresh GET of `/`. Change the file directly and repeat. The browser accepts updates in place. Let Vite invalidate the server imports. Check the raw heading before hydration, including with Nitro enabled.

You can stop here. Admin works independently of how the site serves its HTML.

## Optional on-page editing

Start renders its own document. For a panel on the page, use the installed plugin's `virtual:aux/editor` module. In the root document component in `src/routes/__root.tsx` add the import and effect below. Keep all existing markup.

```tsx
import { useEffect } from 'react'
import { mountEditor } from 'virtual:aux/editor'

// Inside the root component
useEffect(mountEditor, [])
```

With this setup, use `reloadDocument={import.meta.env.DEV}` on links into or out of editable routes. Apply the same rule to programmatic navigation. Ordinary Vite HTML already mounts the editor.

## Client navigation

For TanStack Router or Start with multiple pages and browser history at the root, set `editorMount: 'manual'` alongside `pages` in the Auxiliary config. Add this development component in `src/editor.ts`. If you already mounted the editor as shown above, remove that mount.

Render `{import.meta.env.DEV && <Editor />}` once in the persistent root. Keep the site's normal Link components. Leave admin on its own document.

```ts
import { useEffect } from "react";
import { useRouter } from "@tanstack/react-router";
import { mountEditor } from "virtual:aux/editor";

export function Editor() {
	const router = useRouter();
	useEffect(() => mountEditor((accept, canLeave) => {
		const stop = router.subscribe("onResolved", ({ toLocation }) => accept(toLocation.publicHref));
		const unblock = router.history.block({
			enableBeforeUnload: false,
			blockerFn: ({ nextLocation }) => !canLeave(nextLocation.href),
		});
		function navigate(event: Event) {
			const { href, page } = (event as CustomEvent<{ href?: string; page?: string }>).detail;
			if (!href) return; // Admin owns its own document.
			event.preventDefault();
			if (page) router.history.push(href);
			// Keep the history key and scroll position for panel-only changes.
			else window.history.replaceState(window.history.state, "", href);
		}
		window.addEventListener("auxiliary:navigate", navigate);
		return () => {
			window.removeEventListener("auxiliary:navigate", navigate);
			stop();
			unblock();
		};
	}), [router]);
	return null;
}
```

In the root route's existing search middleware, retain only the editor mode on normal site links in development. Import `retainSearchParams` from `@tanstack/react-router`. For a site without its own search schema, use `retainSearchParams<{ aux_editor?: string }>(["aux_editor"])`. Preserve any existing search handling. Scroll down, close and reopen the editor and check the scroll position. Check a literal ID such as `1.0`, repeated keys and a fragment after closing the panel. Verify the resolved public URL matches the address bar. Sites with custom history, masking, rewrites or redirects need their own tests before opting in.

Use the current route match to look up a detail page. The next URL can appear before the old component unmounts. Test a draft on each page, Back and Forward, and closing and reopening the panel during a save. Verify the editor refuses a departure while recovery storage is unavailable. If a late transition leaves the previous editor in place, return to that page to recover the text. If the router cannot guard departures, keep document navigation or use admin alone.

For dynamic routes, check `routes.includes(location.pathname)` inside the route's `beforeLoad` using `routes` from `virtual:aux/react`. Match the site's trailing slash convention. Keep the lookup inside the handler so each request reads the current paths. Use the same reader for page data and links. On a disposable entry, publish and unpublish with the server running. Check the open list and request fresh server HTML for the list and detail page. Verify the withdrawn address returns 404 and the list drops its link.

Visit `/?aux_editor=panel`, type without saving and check that only your browser preview changes. If an entry also appears in a list, follow a client link there and compare **Drafts** and **Saved** in the floating menu. Read card values from [`useContent().pages`](../../../../README.md#react-live-preview). Return to the entry and reload to check draft recovery. Save and compare the file, the open page and a fresh HTML response again.

Verify one panel on the editable route and none on an unconfigured route. If the site has [inline Edit links](../../../../README.md#inline-edit-links), mark those anchors with `data-aux-edit`. Check that turning off **Page follows editor** keeps the listing visible when editing an entry. Check that the badge hides Edit links and that they stay hidden after navigation. Restore only your test edits.

Run the production build. Check the client and server output for a known draft marker, `/__auxiliary/` and editor markup. Never import the development UI or copy its iframe attributes. The mount function does nothing during server rendering and in production.
