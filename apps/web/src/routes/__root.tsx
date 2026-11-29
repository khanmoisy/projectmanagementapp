import { createRootRoute, Outlet, Scripts, HeadContent } from '@tanstack/react-router';
import { Toaster } from '@managementapp/ui';
import '../styles/app.css';

export const Route = createRootRoute({
  component: RootComponent,
});

function RootComponent() {
  return (
    <html lang="en">
      <head>
        <HeadContent />
        <link rel="stylesheet" href="/_build/assets/client-Lk83zuN7.css" />
      </head>
      <body>
        <div className="min-h-screen bg-background">
          <Outlet />
        </div>
        <Toaster />
        <Scripts />
      </body>
    </html>
  );
}