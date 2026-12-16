import { clerkMiddleware } from "@clerk/nextjs/server";

// Makes the Clerk session available on the server. Access is decided in
// app/(app)/layout.tsx and, for all data, inside the Convex functions.
export default clerkMiddleware();

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
