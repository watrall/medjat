export const placeScopeKey = (workId) => `place-scope:${workId}`;

export const placeKey = (workId, placeId) => `place:${workId}:${placeId}`;

export const citationKey = (workId, label) => `citation:${workId}:${label}`;

export const changesKey = (doi) => `changes:${doi}`;

export const doiKey = (doi) => `doi:${doi}`;

export const notesKey = (doi) => `notes:${doi}`;
