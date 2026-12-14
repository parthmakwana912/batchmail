/**
 * Security Rules Verification Spec for BatchMail Firestore Rules
 * Documents positive and negative authorization test cases matching security_spec.md.
 */

export interface RulesTestCase {
  name: string;
  actor: 'unauthenticated' | 'owner' | 'otherUser' | 'unverifiedOwner';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  expected: 'ALLOW' | 'DENY';
  rationale: string;
}

export const FIRESTORE_RULES_TEST_CASES: RulesTestCase[] = [
  // Default deny & unauthenticated
  {
    name: 'Unauthenticated read of cloudScheduler settings is denied',
    actor: 'unauthenticated',
    operation: 'get',
    path: '/users/uid-a/settings/cloudScheduler',
    expected: 'DENY',
    rationale: 'No anonymous access is permitted anywhere in BatchMail.',
  },
  {
    name: 'Unverified email user cannot write cloudScheduler settings',
    actor: 'unverifiedOwner',
    operation: 'create',
    path: '/users/uid-a/settings/cloudScheduler',
    expected: 'DENY',
    rationale: 'Requires verified Google account email.',
  },
  // Cross-account isolation
  {
    name: 'User B cannot read User A Apps Script secret/URL',
    actor: 'otherUser',
    operation: 'get',
    path: '/users/uid-a/settings/cloudScheduler',
    expected: 'DENY',
    rationale: 'Relay secret and URL are strictly private to the owning UID.',
  },
  {
    name: 'User B cannot list User A scheduled campaigns',
    actor: 'otherUser',
    operation: 'list',
    path: '/users/uid-a/scheduledCampaigns',
    expected: 'DENY',
    rationale: 'Scheduled queues must be strictly isolated per account.',
  },
  // Settings validation
  {
    name: 'Owner can create valid cloudScheduler settings document',
    actor: 'owner',
    operation: 'create',
    path: '/users/uid-a/settings/cloudScheduler',
    expected: 'ALLOW',
    rationale: 'Valid Apps Script URL, secret length, and server timestamps pass.',
  },
  {
    name: 'Owner cannot create arbitrary settings document ID',
    actor: 'owner',
    operation: 'create',
    path: '/users/uid-a/settings/otherDoc',
    expected: 'DENY',
    rationale: 'Only the fixed cloudScheduler settings document is allowed.',
  },
  {
    name: 'Owner cannot save non-Apps-Script URL in webAppUrl',
    actor: 'owner',
    operation: 'create',
    path: '/users/uid-a/settings/cloudScheduler',
    expected: 'DENY',
    rationale: 'Prevents SSRF or malicious endpoint persistence via regex check.',
  },
  {
    name: 'Owner cannot list settings subcollection',
    actor: 'owner',
    operation: 'list',
    path: '/users/uid-a/settings',
    expected: 'DENY',
    rationale: 'Direct get on cloudScheduler is used instead of collection listing.',
  },
  // Scheduled campaigns validation & terminal state lock
  {
    name: 'Owner can create valid cloud scheduled campaign record',
    actor: 'owner',
    operation: 'create',
    path: '/users/uid-a/scheduledCampaigns/sched-1700000000000-ab12',
    expected: 'ALLOW',
    rationale: 'Valid bounded metadata with ownerId == auth.uid passes.',
  },
  {
    name: 'Owner can sync status on pending cloud campaign',
    actor: 'owner',
    operation: 'update',
    path: '/users/uid-a/scheduledCampaigns/sched-1700000000000-ab12',
    expected: 'ALLOW',
    rationale: 'Allowed status sync action while existing status != completed.',
  },
  {
    name: 'Owner can mark outcomeNotified true on completed campaign',
    actor: 'owner',
    operation: 'update',
    path: '/users/uid-a/scheduledCampaigns/sched-1700000000000-ab12',
    expected: 'ALLOW',
    rationale: 'Explicit acknowledge action permits false -> true transition only.',
  },
  {
    name: 'Owner cannot mutate sentCount or status on completed campaign',
    actor: 'owner',
    operation: 'update',
    path: '/users/uid-a/scheduledCampaigns/sched-1700000000000-ab12',
    expected: 'DENY',
    rationale: 'Terminal state lock prevents tampering with completed delivery records.',
  },
  {
    name: 'Owner can delete own scheduled campaign on cancel or clear completed',
    actor: 'owner',
    operation: 'delete',
    path: '/users/uid-a/scheduledCampaigns/sched-1700000000000-ab12',
    expected: 'ALLOW',
    rationale: 'Owners may cancel or dismiss their own scheduled records.',
  },
];
