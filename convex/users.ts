import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { fail, getCurrentUser } from "./lib/auth";

/** Creates or refreshes the caller's row. Everything comes from the verified token. */
export const ensure = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) fail("UNAUTHENTICATED", "Sign in to continue.");
    if (!identity.email) {
      fail("INVALID", "Clerk didn’t share an email. Add the session token claims from the README.");
    }
    if (identity.emailVerified === false) {
      fail("INVALID", "LendLoop needs a verified email address to notify you.");
    }
    // Neighbors only ever see a first name.
    const name =
      identity.givenName?.trim() || identity.name?.trim().split(/\s+/)[0] || "Neighbor";

    const existing = await getCurrentUser(ctx);
    if (existing) {
      if (existing.name !== name || existing.email !== identity.email) {
        await ctx.db.patch(existing._id, { name, email: identity.email });
      }
      return;
    }
    await ctx.db.insert("users", {
      tokenIdentifier: identity.tokenIdentifier,
      name,
      email: identity.email,
      role: "user",
      trustedLender: false,
    });
  },
});

export const me = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    return user && { id: user._id, name: user.name, role: user.role };
  },
});

/**
 * Internal, so only someone with deployment access can change a role:
 *   npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
 */
export const setRole = internalMutation({
  args: { email: v.string(), role: v.union(v.literal("user"), v.literal("admin")) },
  handler: async (ctx, { email, role }) => {
    const matches = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .collect();
    const [user] = matches;
    if (!user) throw new Error("No such user. They must sign in once first.");
    if (matches.length > 1) throw new Error("More than one user has this email.");
    await ctx.db.patch(user._id, { role });
    return `${user.name} is now ${role}`;
  },
});
