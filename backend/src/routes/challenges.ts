import { db } from "../db";
import { challenges, challengeVotes, ideas, comments, users, ideaVotes, commentVotes, challengeDrafts, challengeDraftRevisions, challengeDraftProposals, domains } from "../db/schema";
import { eq, desc, asc, and, sql, or, getTableColumns, ilike, gte, lt, isNull, inArray, type SQL } from "drizzle-orm";
import { authenticate, optionalAuth } from "../middleware/auth";
import { applyReputationChange, getVoteDelta } from "../services/reputation";
import { TEXT_LIMITS, checkTextLimits, checkTagList, lengthError } from "../utils/text-limits";
import { limitWrite } from "../utils/rate-limit";
import { challengeOrderBy, parseChallengeSort } from "../utils/challenge-sort";
import { WORLDWIDE_COUNTRY_FILTER, canonicalCategory, CHALLENGE_CATEGORIES, parseChallengeLocation, parseCountryFilter, parseLanguageFilter } from "../utils/challenge-fields";
import { autoFollowChallenge, notifyProposalResolved, notifyProposalSubmitted } from "../services/notifications";

export const CHALLENGE_TYPES = ["challenge", "proposal"] as const;

// Get all challenges with top idea and comments
export async function handleGetChallenges(req: Request): Promise<Response> {
  const authResult = await optionalAuth(req);
  const userId = authResult instanceof Response ? null : (authResult.user?.userId ?? null);

  try {
    // Parse pagination parameters from query string
    const url = new URL(req.url);
    const page = Math.max(1, parseInt(url.searchParams.get('page') || '1') || 1);
    const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get('limit') || '20') || 20));
    const offset = (page - 1) * limit;

    // Optional filters: q (title/description), from/to (createdAt, to is exclusive), tag (repeatable, AND)
    const filters: SQL[] = [];
    const q = url.searchParams.get('q')?.trim();
    if (q) {
      const pattern = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
      filters.push(or(ilike(challenges.title, pattern), ilike(challenges.description, pattern))!);
    }
    const from = new Date(url.searchParams.get('from') ?? '');
    if (!isNaN(from.getTime())) filters.push(gte(challenges.createdAt, from));
    const to = new Date(url.searchParams.get('to') ?? '');
    if (!isNaN(to.getTime())) filters.push(lt(challenges.createdAt, to));
    const tagList = url.searchParams.getAll('tag').filter(Boolean);
    if (tagList.length) {
      filters.push(sql`${challenges.tags}::jsonb @> ${JSON.stringify(tagList)}::jsonb`);
    }
    const type = url.searchParams.get('type');
    if (type && (CHALLENGE_TYPES as readonly string[]).includes(type)) {
      filters.push(eq(challenges.type, type));
    }
    // Category is free text, so like `tag` an unknown value simply matches nothing
    const category = url.searchParams.get('category')?.trim();
    if (category) {
      filters.push(sql`lower(${challenges.category}) = lower(${category})`);
    }
    // Like `category`, an unknown country or language simply matches nothing
    const country = parseCountryFilter(url.searchParams.get('country'));
    if (country) {
      filters.push(country === WORLDWIDE_COUNTRY_FILTER ? isNull(challenges.countryCode) : eq(challenges.countryCode, country));
    }
    const language = parseLanguageFilter(url.searchParams.get('language'));
    if (language) {
      filters.push(eq(challenges.language, language));
    }
    // Civic domain is matched by slug; an unknown slug simply matches nothing
    const domainSlug = url.searchParams.get('domain')?.trim();
    if (domainSlug) {
      filters.push(sql`${challenges.domainId} in (select ${domains.id} from ${domains} where ${domains.slug} = ${domainSlug})`);
    }
    const where = filters.length ? and(...filters) : undefined;

    const [{ total }] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(challenges)
      .where(where);

    const allChallenges = await db
      .select({
        id: challenges.id,
        creatorId: challenges.creatorId,
        creatorUsername: users.username,
        type: challenges.type,
        category: challenges.category,
        domainSlug: domains.slug,
        domainName: domains.name,
        title: challenges.title,
        description: challenges.description,
        urgency: challenges.urgency,
        participantCount: challenges.participantCount,
        rewardPool: challenges.rewardPool,
        deadline: challenges.deadline,
        tags: challenges.tags,
        votes: challenges.votes,
        isMarked: challenges.isMarked,
        countryCode: challenges.countryCode,
        place: challenges.place,
        language: challenges.language,
        createdAt: challenges.createdAt,
        updatedAt: challenges.updatedAt,
      })
      .from(challenges)
      .leftJoin(users, eq(challenges.creatorId, users.id))
      .leftJoin(domains, eq(challenges.domainId, domains.id))
      .where(where)
      .orderBy(...challengeOrderBy(parseChallengeSort(url.searchParams.get('sort'))))
      .limit(limit)
      .offset(offset);

    // If user is authenticated, check which items they've voted on
    let userVotedChallengeIds: number[] = [];
    let userVotedIdeaIds: number[] = [];
    let userVotedCommentIds: number[] = [];
    
    if (userId) {
      const challengeVotesData = await db
        .select({ challengeId: challengeVotes.challengeId })
        .from(challengeVotes)
        .where(eq(challengeVotes.userId, userId));
      userVotedChallengeIds = challengeVotesData.map(v => v.challengeId);

      const ideaVotesData = await db
        .select({ ideaId: ideaVotes.ideaId })
        .from(ideaVotes)
        .where(eq(ideaVotes.userId, userId));
      userVotedIdeaIds = ideaVotesData.map(v => v.ideaId);

      const commentVotesData = await db
        .select({ commentId: commentVotes.commentId })
        .from(commentVotes)
        .where(eq(commentVotes.userId, userId));
      userVotedCommentIds = commentVotesData.map(v => v.commentId);
    }

    // Build challenge data with top idea and comments
    const challengesWithData = await Promise.all(
      allChallenges.map(async (challenge) => {
        const voted = userVotedChallengeIds.includes(challenge.id);

        // Get the most voted idea (post) for this challenge
        const topIdeas = await db
          .select({
            id: ideas.id,
            title: ideas.title,
            content: ideas.content,
            authorId: ideas.authorId,
            challengeId: ideas.challengeId,
            score: ideas.score,
            viewCount: ideas.viewCount,
            isPinned: ideas.isPinned,
            isClosed: ideas.isClosed,
            isMarked: ideas.isMarked,
            createdAt: ideas.createdAt,
            updatedAt: ideas.updatedAt,
            authorUsername: users.username,
            authorDisplayName: users.displayName,
            authorAvatarUrl: users.avatarUrl,
          })
          .from(ideas)
          .innerJoin(users, eq(ideas.authorId, users.id))
          .where(eq(ideas.challengeId, challenge.id))
          .orderBy(desc(ideas.score), desc(ideas.createdAt))
          .limit(1);

        let topIdea = null;
        if (topIdeas.length > 0) {
          const idea = topIdeas[0];
          topIdea = {
            ...idea,
            voted: userVotedIdeaIds.includes(idea.id),
          };
        }

        // Get the total number of ideas submitted for this challenge
        const [{ ideaCount }] = await db
          .select({ ideaCount: sql<number>`count(*)::int` })
          .from(ideas)
          .where(eq(ideas.challengeId, challenge.id));

        // Get top 3 comments posted directly on the challenge
        let challengeComments: any[] = [];
        {
          const whereClause = eq(comments.challengeId, challenge.id);

          const commentsData = await db
            .select({
              id: comments.id,
              content: comments.content,
              ideaId: comments.ideaId,
              challengeId: comments.challengeId,
              authorId: comments.authorId,
              parentId: comments.parentId,
              score: comments.score,
              isAccepted: comments.isAccepted,
              isMarked: comments.isMarked,
              createdAt: comments.createdAt,
              updatedAt: comments.updatedAt,
              authorUsername: users.username,
              authorDisplayName: users.displayName,
              authorAvatarUrl: users.avatarUrl,
            })
            .from(comments)
            .innerJoin(users, eq(comments.authorId, users.id))
            .where(whereClause)
            .orderBy(desc(comments.score), desc(comments.createdAt))
            .limit(3);
          
          // Add voted status to comments
          challengeComments = commentsData.map(comment => ({
            ...comment,
            voted: userVotedCommentIds.includes(comment.id),
          }));
        }

        return {
          challenge: {
            ...challenge,
            voted,
          },
          topIdea,
          ideaCount,
          comments: challengeComments,
        };
      })
    );

    return new Response(
      JSON.stringify(challengesWithData),
      { status: 200, headers: { "Content-Type": "application/json", "X-Total-Count": String(total) } }
    );
  } catch (error) {
    console.error("Error fetching challenges:", error);
    return new Response(
      JSON.stringify({ error: "Failed to fetch challenges" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}

// Get all distinct challenge tags
export async function handleGetChallengeTags(): Promise<Response> {
  try {
    const rows = await db.execute<{ tag: string }>(sql`
      SELECT DISTINCT jsonb_array_elements_text(${challenges.tags}::jsonb) AS tag
      FROM ${challenges}
      ORDER BY tag
    `);
    return new Response(
      JSON.stringify(rows.map(r => r.tag)),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Error fetching challenge tags:", error);
    return new Response(
      JSON.stringify({ error: "Failed to fetch tags" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}

// Create new challenge
export async function handleCreateChallenge(req: Request): Promise<Response> {
  const authResult = await authenticate(req);
  if (authResult instanceof Response) return authResult;
  const limited = limitWrite(authResult.user.userId, "challenge");
  if (limited) return limited;

  try {
    const { type = "challenge", category, domainSlug, title, description, urgency, rewardPool, deadline, tags: tagList, countryCode, place, language } = await req.json();

    if (!(CHALLENGE_TYPES as readonly string[]).includes(type)) {
      return new Response(
        JSON.stringify({ error: "Invalid type. Must be challenge or proposal" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    // Validate input
    // Topic and civic domain are optional: they default to "Other" / "general-civic"
    if (!title || !description || !urgency) {
      return new Response(
        JSON.stringify({ error: "Title, description, and urgency are required" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const limitError = checkTextLimits({
      Category: [category ?? "", TEXT_LIMITS.category],
      Title: [title, TEXT_LIMITS.title],
      Description: [description, TEXT_LIMITS.body],
      "Reward pool": [rewardPool, TEXT_LIMITS.rewardPool],
    }) ?? checkTagList(tagList);
    if (limitError) return lengthError(limitError);

    const knownCategory = canonicalCategory(category || "Other");
    if (!knownCategory) {
      return new Response(
        JSON.stringify({ error: `Invalid category. Must be one of: ${CHALLENGE_CATEGORIES.join(", ")}` }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const location = parseChallengeLocation({ countryCode, place, language });
    if (!location.ok) {
      return new Response(
        JSON.stringify({ error: location.error }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    // Validate urgency value
    const validUrgencies = ['Low', 'Medium', 'High', 'Critical'];
    if (!validUrgencies.includes(urgency)) {
      return new Response(
        JSON.stringify({ error: "Invalid urgency value. Must be Low, Medium, High, or Critical" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const [domain] = await db
      .select({ id: domains.id, slug: domains.slug, name: domains.name })
      .from(domains)
      .where(eq(domains.slug, domainSlug || "general-civic"))
      .limit(1);

    if (!domain) {
      return new Response(
        JSON.stringify({ error: "Invalid civic domain" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    // Create challenge
    const [newChallenge] = await db
      .insert(challenges)
      .values({
        creatorId: authResult.user.userId,
        domainId: domain.id,
        type,
        category: knownCategory,
        title,
        description,
        urgency,
        rewardPool: rewardPool || null,
        deadline: deadline ? new Date(deadline) : null,
        tags: tagList || [],
        ...location.value,
        participantCount: 0,
        votes: 0,
      })
      .returning();
    await autoFollowChallenge(authResult.user.userId, newChallenge.id);

    return new Response(
      JSON.stringify({ ...newChallenge, domainSlug: domain.slug, domainName: domain.name }),
      { status: 201, headers: { "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Error creating challenge:", error);
    return new Response(
      JSON.stringify({ error: "Failed to create challenge" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}

// Vote on challenge
export async function handleVoteChallenge(req: Request): Promise<Response> {
  const authResult = await authenticate(req);
  if (authResult instanceof Response) return authResult;
  const limited = limitWrite(authResult.user.userId, "vote");
  if (limited) return limited;

  try {
    const { challengeId } = await req.json();

    if (!challengeId) {
      return new Response(
        JSON.stringify({ error: "Challenge ID is required" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const result = await db.transaction(async (tx) => {
      const [challenge] = await tx
        .select()
        .from(challenges)
        .where(eq(challenges.id, challengeId))
        .limit(1)
        .for("update");

      if (!challenge) {
        return { status: 404, body: { error: "Challenge not found" } };
      }

      if (challenge.isMarked) {
        return { status: 403, body: { error: "This content has been reviewed by a moderator and cannot be voted on" } };
      }

      if (challenge.creatorId === authResult.user.userId) {
        return { status: 403, body: { error: "You cannot vote on your own content" } };
      }

      const [existingVote] = await tx
        .select()
        .from(challengeVotes)
        .where(and(
          eq(challengeVotes.challengeId, challengeId),
          eq(challengeVotes.userId, authResult.user.userId)
        ))
        .limit(1);

      const nextValue = existingVote ? null : 1;
      const reputationDelta = getVoteDelta(existingVote?.value ?? null, nextValue);

      if (existingVote) {
        await tx.delete(challengeVotes).where(eq(challengeVotes.id, existingVote.id));
      } else {
        await tx.insert(challengeVotes).values({
          challengeId,
          userId: authResult.user.userId,
          value: 1,
        });
      }

      await tx
        .update(challenges)
        .set({ votes: sql`${challenges.votes} + ${reputationDelta}` })
        .where(eq(challenges.id, challengeId));

      if (challenge.creatorId != null) {
        await applyReputationChange(tx, {
          userId: challenge.creatorId,
          actorId: authResult.user.userId,
          domainId: challenge.domainId,
          amount: reputationDelta,
          actionType: "CHALLENGE_VOTE",
          contentType: "challenge",
          contentId: challengeId,
        });
      }

      return {
        status: 200,
        body: {
          message: existingVote ? "Vote removed" : "Vote added",
          votes: challenge.votes + reputationDelta,
          voted: !existingVote,
        },
      };
    });

    return new Response(JSON.stringify(result.body), {
      status: result.status,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Error voting on challenge:", error);
    return new Response(
      JSON.stringify({ error: "Failed to vote on challenge" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}

// Get single challenge by ID
export async function handleGetChallenge(req: Request, challengeId: number): Promise<Response> {
  const authResult = await optionalAuth(req);
  const userId = authResult instanceof Response ? null : (authResult.user?.userId ?? null);

  try {
    const [row] = await db
      .select({ challenge: challenges, domainSlug: domains.slug, domainName: domains.name })
      .from(challenges)
      .leftJoin(domains, eq(challenges.domainId, domains.id))
      .where(eq(challenges.id, challengeId))
      .limit(1);
    const challenge = row && { ...row.challenge, domainSlug: row.domainSlug, domainName: row.domainName };

    if (!challenge) {
      return new Response(
        JSON.stringify({ error: "Challenge not found" }),
        { status: 404, headers: { "Content-Type": "application/json" } }
      );
    }

    // Check if user voted on this challenge
    let voted = false;
    if (userId) {
      const vote = await db
        .select()
        .from(challengeVotes)
        .where(
          and(
            eq(challengeVotes.challengeId, challengeId),
            eq(challengeVotes.userId, userId)
          )
        )
        .limit(1);
      voted = vote.length > 0;
    }

    return new Response(
      JSON.stringify({ ...challenge, voted }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Error fetching challenge:", error);
    return new Response(
      JSON.stringify({ error: "Failed to fetch challenge" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}

// Update challenge title and description (creator only)
export async function handleUpdateChallenge(req: Request, challengeId: number): Promise<Response> {
  const authResult = await authenticate(req);
  if (authResult instanceof Response) return authResult;
  const limited = limitWrite(authResult.user.userId, "edit");
  if (limited) return limited;

  try {
    const { title, description } = await req.json();

    if (typeof title !== "string" || typeof description !== "string" || !title.trim() || !description.trim()) {
      return new Response(
        JSON.stringify({ error: "Title and description are required" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const limitError = checkTextLimits({
      Title: [title, TEXT_LIMITS.title],
      Description: [description, TEXT_LIMITS.body],
    });
    if (limitError) return lengthError(limitError);

    const [challenge] = await db
      .select({ creatorId: challenges.creatorId, isMarked: challenges.isMarked })
      .from(challenges)
      .where(eq(challenges.id, challengeId))
      .limit(1);

    if (!challenge) {
      return new Response(
        JSON.stringify({ error: "Challenge not found" }),
        { status: 404, headers: { "Content-Type": "application/json" } }
      );
    }

    if (challenge.creatorId !== authResult.user.userId) {
      return new Response(
        JSON.stringify({ error: "You don't have permission to edit this challenge" }),
        { status: 403, headers: { "Content-Type": "application/json" } }
      );
    }

    if (challenge.isMarked) {
      return new Response(
        JSON.stringify({ error: "This content has been reviewed by a moderator and cannot be edited" }),
        { status: 403, headers: { "Content-Type": "application/json" } }
      );
    }

    const [updated] = await db
      .update(challenges)
      .set({ title: title.trim(), description, updatedAt: new Date() })
      .where(eq(challenges.id, challengeId))
      .returning({ id: challenges.id, title: challenges.title, description: challenges.description, updatedAt: challenges.updatedAt });

    return new Response(
      JSON.stringify(updated),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Error updating challenge:", error);
    return new Response(
      JSON.stringify({ error: "Failed to update challenge" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}

// Get featured challenges (top 3 highest voted) with top idea and comments for each
export async function handleGetFeaturedChallenge(req: Request): Promise<Response> {
  const authResult = await optionalAuth(req);
  const userId = authResult instanceof Response ? null : (authResult.user?.userId ?? null);

  try {
    // Top 3 by votes; unvoted challenges fill in, newest first
    const topChallenges = await db
      .select({
        ...getTableColumns(challenges),
        creatorUsername: users.username,
      })
      .from(challenges)
      .leftJoin(users, eq(challenges.creatorId, users.id))
      .orderBy(desc(challenges.votes), desc(challenges.createdAt))
      .limit(3);

    if (topChallenges.length === 0) {
      return new Response(
        JSON.stringify([]),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    // Get user's votes for all these challenges
    let userVotedChallengeIds: number[] = [];
    if (userId) {
      const votes = await db
        .select({ challengeId: challengeVotes.challengeId })
        .from(challengeVotes)
        .where(eq(challengeVotes.userId, userId));
      userVotedChallengeIds = votes.map(v => v.challengeId);
    }

    // Get user's votes for ideas and comments if authenticated
    let userVotedIdeaIds: number[] = [];
    let userVotedCommentIds: number[] = [];
    if (userId) {
      const ideaVotesData = await db
        .select({ ideaId: ideaVotes.ideaId })
        .from(ideaVotes)
        .where(eq(ideaVotes.userId, userId));
      userVotedIdeaIds = ideaVotesData.map(v => v.ideaId);

      const commentVotesData = await db
        .select({ commentId: commentVotes.commentId })
        .from(commentVotes)
        .where(eq(commentVotes.userId, userId));
      userVotedCommentIds = commentVotesData.map(v => v.commentId);
    }

    // Build featured data for each challenge
    const featuredChallenges = await Promise.all(
      topChallenges.map(async (challenge) => {
        const voted = userVotedChallengeIds.includes(challenge.id);

        // Get the most voted idea (post) for this challenge
        const topIdeas = await db
          .select({
            id: ideas.id,
            title: ideas.title,
            content: ideas.content,
            authorId: ideas.authorId,
            challengeId: ideas.challengeId,
            score: ideas.score,
            viewCount: ideas.viewCount,
            isPinned: ideas.isPinned,
            isClosed: ideas.isClosed,
            isMarked: ideas.isMarked,
            createdAt: ideas.createdAt,
            updatedAt: ideas.updatedAt,
            authorUsername: users.username,
            authorDisplayName: users.displayName,
            authorAvatarUrl: users.avatarUrl,
          })
          .from(ideas)
          .innerJoin(users, eq(ideas.authorId, users.id))
          .where(eq(ideas.challengeId, challenge.id))
          .orderBy(desc(ideas.score), desc(ideas.createdAt))
          .limit(1);

        let topIdea = null;
        if (topIdeas.length > 0) {
          const idea = topIdeas[0];
          topIdea = {
            ...idea,
            voted: userVotedIdeaIds.includes(idea.id),
          };
        }

        // Get the total number of ideas submitted for this challenge
        const [{ ideaCount }] = await db
          .select({ ideaCount: sql<number>`count(*)::int` })
          .from(ideas)
          .where(eq(ideas.challengeId, challenge.id));

        // Get top comments posted directly on the challenge
        let challengeComments: any[] = [];
        {
          const whereClause = eq(comments.challengeId, challenge.id);

          const commentsData = await db
            .select({
              id: comments.id,
              content: comments.content,
              ideaId: comments.ideaId,
              challengeId: comments.challengeId,
              authorId: comments.authorId,
              parentId: comments.parentId,
              score: comments.score,
              isAccepted: comments.isAccepted,
              isMarked: comments.isMarked,
              createdAt: comments.createdAt,
              updatedAt: comments.updatedAt,
              authorUsername: users.username,
              authorDisplayName: users.displayName,
              authorAvatarUrl: users.avatarUrl,
            })
            .from(comments)
            .innerJoin(users, eq(comments.authorId, users.id))
            .where(whereClause)
            .orderBy(desc(comments.score), desc(comments.createdAt))
            .limit(10);
          
          // Add voted status to comments
          challengeComments = commentsData.map(comment => ({
            ...comment,
            voted: userVotedCommentIds.includes(comment.id),
          }));
        }

        return {
          challenge: {
            ...challenge,
            voted,
          },
          topIdea,
          ideaCount,
          comments: challengeComments,
        };
      })
    );

    return new Response(
      JSON.stringify(featuredChallenges),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Error fetching featured challenges:", error);
    return new Response(
      JSON.stringify({ error: "Failed to fetch featured challenges" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}

// Create challenge draft
export async function handleCreateChallengeDraft(req: Request, challengeId: number): Promise<Response> {
  const authResult = await authenticate(req);
  if (authResult instanceof Response) return authResult;
  const limited = limitWrite(authResult.user.userId, "draft");
  if (limited) return limited;

  try {
    const { content } = await req.json();

    // Validate input
    if (!content || content.trim().length === 0) {
      return new Response(
        JSON.stringify({ error: "Content is required" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    // Validate content length (max 5000 characters)
    if (content.length > 5000) {
      return new Response(
        JSON.stringify({ error: "Content must be less than 5000 characters" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    // Check if challenge exists
    const challenge = await db
      .select()
      .from(challenges)
      .where(eq(challenges.id, challengeId))
      .limit(1);

    if (challenge.length === 0) {
      return new Response(
        JSON.stringify({ error: "Challenge not found" }),
        { status: 404, headers: { "Content-Type": "application/json" } }
      );
    }

    // Check if draft already exists
    const existingDraft = await db
      .select()
      .from(challengeDrafts)
      .where(eq(challengeDrafts.challengeId, challengeId))
      .limit(1);

    if (existingDraft.length > 0) {
      return new Response(
        JSON.stringify({ error: "A draft already exists for this challenge" }),
        { status: 409, headers: { "Content-Type": "application/json" } }
      );
    }

    // Create draft
    const [newDraft] = await db
      .insert(challengeDrafts)
      .values({
        challengeId,
        creatorId: authResult.user.userId,
        content: content.trim(),
      })
      .returning();

    // Get creator username
    const creator = await db
      .select({ username: users.username })
      .from(users)
      .where(eq(users.id, authResult.user.userId))
      .limit(1);

    return new Response(
      JSON.stringify({
        ...newDraft,
        creatorUsername: creator[0]?.username || 'Unknown',
      }),
      { status: 201, headers: { "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Error creating challenge draft:", error);
    return new Response(
      JSON.stringify({ error: "Failed to create draft" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}

// Get challenge draft
export async function handleGetChallengeDraft(req: Request, challengeId: number): Promise<Response> {
  const authResult = await optionalAuth(req);

  try {
    const draft = await db
      .select({
        id: challengeDrafts.id,
        challengeId: challengeDrafts.challengeId,
        creatorId: challengeDrafts.creatorId,
        content: challengeDrafts.content,
        createdAt: challengeDrafts.createdAt,
        updatedAt: challengeDrafts.updatedAt,
        creatorUsername: users.username,
      })
      .from(challengeDrafts)
      .innerJoin(users, eq(challengeDrafts.creatorId, users.id))
      .where(eq(challengeDrafts.challengeId, challengeId))
      .limit(1);

    if (draft.length === 0) {
      return new Response(
        JSON.stringify({ error: "Draft not found" }),
        { status: 404, headers: { "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify(draft[0]),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Error fetching challenge draft:", error);
    return new Response(
      JSON.stringify({ error: "Failed to fetch draft" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}

// Update challenge draft
export async function handleUpdateChallengeDraft(req: Request, challengeId: number): Promise<Response> {
  const authResult = await authenticate(req);
  if (authResult instanceof Response) return authResult;
  const limited = limitWrite(authResult.user.userId, "draft");
  if (limited) return limited;

  try {
    const { content } = await req.json();

    // Validate input
    if (!content || content.trim().length === 0) {
      return new Response(
        JSON.stringify({ error: "Content is required" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    // Validate content length (max 5000 characters)
    if (content.length > 5000) {
      return new Response(
        JSON.stringify({ error: "Content must be less than 5000 characters" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    // Get existing draft
    const existingDraft = await db
      .select()
      .from(challengeDrafts)
      .where(eq(challengeDrafts.challengeId, challengeId))
      .limit(1);

    if (existingDraft.length === 0) {
      return new Response(
        JSON.stringify({ error: "Draft not found" }),
        { status: 404, headers: { "Content-Type": "application/json" } }
      );
    }

    // Check ownership - non-creators create a proposal instead
    if (existingDraft[0].creatorId !== authResult.user.userId) {
      // Create a proposal for the draft creator to review
      const [proposal] = await db
        .insert(challengeDraftProposals)
        .values({
          draftId: existingDraft[0].id,
          proposerId: authResult.user.userId,
          content: content.trim(),
        })
        .returning();
      notifyProposalSubmitted(proposal.id);

      // Get proposer username
      const proposer = await db
        .select({ username: users.username })
        .from(users)
        .where(eq(users.id, authResult.user.userId))
        .limit(1);

      return new Response(
        JSON.stringify({
          type: 'proposal',
          data: {
            ...proposal,
            proposerUsername: proposer[0]?.username || 'Unknown',
          },
        }),
        { status: 201, headers: { "Content-Type": "application/json" } }
      );
    }

    // Save current version to revision history
    await db
      .insert(challengeDraftRevisions)
      .values({
        draftId: existingDraft[0].id,
        editorId: authResult.user.userId,
        content: existingDraft[0].content,
      });

    // Update draft
    const [updatedDraft] = await db
      .update(challengeDrafts)
      .set({
        content: content.trim(),
        updatedAt: new Date(),
      })
      .where(eq(challengeDrafts.challengeId, challengeId))
      .returning();

    // Get creator username
    const creator = await db
      .select({ username: users.username })
      .from(users)
      .where(eq(users.id, updatedDraft.creatorId))
      .limit(1);

    return new Response(
      JSON.stringify({
        ...updatedDraft,
        creatorUsername: creator[0]?.username || 'Unknown',
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Error updating challenge draft:", error);
    return new Response(
      JSON.stringify({ error: "Failed to update draft" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}

// Get challenge draft revision history
export async function handleGetChallengeDraftRevisions(req: Request, challengeId: number): Promise<Response> {
  const authResult = await optionalAuth(req);

  try {
    // Get draft ID for this challenge
    const draft = await db
      .select({ id: challengeDrafts.id })
      .from(challengeDrafts)
      .where(eq(challengeDrafts.challengeId, challengeId))
      .limit(1);

    if (draft.length === 0) {
      return new Response(
        JSON.stringify({ error: "Draft not found" }),
        { status: 404, headers: { "Content-Type": "application/json" } }
      );
    }

    // Get all revisions
    const revisions = await db
      .select({
        id: challengeDraftRevisions.id,
        draftId: challengeDraftRevisions.draftId,
        editorId: challengeDraftRevisions.editorId,
        content: challengeDraftRevisions.content,
        createdAt: challengeDraftRevisions.createdAt,
        editorUsername: users.username,
      })
      .from(challengeDraftRevisions)
      .innerJoin(users, eq(challengeDraftRevisions.editorId, users.id))
      .where(eq(challengeDraftRevisions.draftId, draft[0].id))
      .orderBy(desc(challengeDraftRevisions.createdAt));

    return new Response(
      JSON.stringify(revisions),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Error fetching draft revisions:", error);
    return new Response(
      JSON.stringify({ error: "Failed to fetch revisions" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}

// Get draft proposals (pending, for draft creator)
export async function handleGetDraftProposals(req: Request, challengeId: number): Promise<Response> {
  const authResult = await optionalAuth(req);

  try {
    // Get draft for this challenge
    const draft = await db
      .select({ id: challengeDrafts.id, creatorId: challengeDrafts.creatorId })
      .from(challengeDrafts)
      .where(eq(challengeDrafts.challengeId, challengeId))
      .limit(1);

    if (draft.length === 0) {
      return new Response(
        JSON.stringify({ error: "Draft not found" }),
        { status: 404, headers: { "Content-Type": "application/json" } }
      );
    }

    // Get all proposals (pending first, then resolved)
    const proposals = await db
      .select({
        id: challengeDraftProposals.id,
        draftId: challengeDraftProposals.draftId,
        proposerId: challengeDraftProposals.proposerId,
        content: challengeDraftProposals.content,
        status: challengeDraftProposals.status,
        resolvedAt: challengeDraftProposals.resolvedAt,
        createdAt: challengeDraftProposals.createdAt,
        proposerUsername: users.username,
      })
      .from(challengeDraftProposals)
      .innerJoin(users, eq(challengeDraftProposals.proposerId, users.id))
      .where(eq(challengeDraftProposals.draftId, draft[0].id))
      .orderBy(desc(challengeDraftProposals.createdAt));

    return new Response(
      JSON.stringify(proposals),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Error fetching draft proposals:", error);
    return new Response(
      JSON.stringify({ error: "Failed to fetch change requests" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}

// Resolve a draft proposal (accept or reject) - only draft creator
export async function handleResolveDraftProposal(req: Request, challengeId: number, proposalId: number): Promise<Response> {
  const authResult = await authenticate(req);
  if (authResult instanceof Response) return authResult;
  const limited = limitWrite(authResult.user.userId, "draft");
  if (limited) return limited;

  try {
    const { action, editedContent } = await req.json(); // 'accept' or 'reject', optional editedContent

    if (!action || !['accept', 'reject'].includes(action)) {
      return new Response(
        JSON.stringify({ error: "Action must be 'accept' or 'reject'" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const limitError = checkTextLimits({ "Edited content": [editedContent, TEXT_LIMITS.body] });
    if (limitError) return lengthError(limitError);

    // Get draft and verify creator
    const draft = await db
      .select()
      .from(challengeDrafts)
      .where(eq(challengeDrafts.challengeId, challengeId))
      .limit(1);

    if (draft.length === 0) {
      return new Response(
        JSON.stringify({ error: "Draft not found" }),
        { status: 404, headers: { "Content-Type": "application/json" } }
      );
    }

    if (draft[0].creatorId !== authResult.user.userId) {
      return new Response(
        JSON.stringify({ error: "Only the draft creator can resolve change requests" }),
        { status: 403, headers: { "Content-Type": "application/json" } }
      );
    }

    // Get the proposal
    const proposal = await db
      .select()
      .from(challengeDraftProposals)
      .where(and(
        eq(challengeDraftProposals.id, proposalId),
        eq(challengeDraftProposals.draftId, draft[0].id),
      ))
      .limit(1);

    if (proposal.length === 0) {
      return new Response(
        JSON.stringify({ error: "Change request not found" }),
        { status: 404, headers: { "Content-Type": "application/json" } }
      );
    }

    if (proposal[0].status !== 'pending') {
      return new Response(
        JSON.stringify({ error: "Change request has already been resolved" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    if (action === 'accept') {
      // Use editedContent if provided (creator modified the proposal), otherwise use original proposal content
      const mergeContent = (editedContent && editedContent.trim().length > 0)
        ? editedContent.trim()
        : proposal[0].content;

      // Save current draft content to revision history
      await db
        .insert(challengeDraftRevisions)
        .values({
          draftId: draft[0].id,
          editorId: proposal[0].proposerId,
          content: draft[0].content,
        });

      // Update draft with merged content
      await db
        .update(challengeDrafts)
        .set({
          content: mergeContent,
          updatedAt: new Date(),
        })
        .where(eq(challengeDrafts.id, draft[0].id));
    }

    // Mark proposal as resolved
    const [resolved] = await db
      .update(challengeDraftProposals)
      .set({
        status: action === 'accept' ? 'accepted' : 'rejected',
        resolvedAt: new Date(),
      })
      .where(eq(challengeDraftProposals.id, proposalId))
      .returning();
    notifyProposalResolved(resolved.id);

    // Get proposer username
    const proposer = await db
      .select({ username: users.username })
      .from(users)
      .where(eq(users.id, resolved.proposerId))
      .limit(1);

    return new Response(
      JSON.stringify({
        ...resolved,
        proposerUsername: proposer[0]?.username || 'Unknown',
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Error resolving draft proposal:", error);
    return new Response(
      JSON.stringify({ error: "Failed to resolve change request" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}
