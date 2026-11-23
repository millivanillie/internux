// Which job titles belong on the board.
//
// We only list UX, UI, graphic design and product design roles. A title has to
// name one of those (e.g. "UX Design Intern", "UI/UX Co-op", "Graphic Designer
// Intern", "Product Designer Intern"), and must not be an engineering role
// (e.g. "Product Design Engineer", "Software Engineering Intern").
export const ALLOWED_TITLE = /\b(ux|ui|user experience|user interface|graphic design(er|ers)?|graphics? designer|product design(er|ers)?)\b/i;
export const EXCLUDED_TITLE = /\bengineer(s|ing)?\b/i;

export const isAllowedTitle = (title = "") => ALLOWED_TITLE.test(title) && !EXCLUDED_TITLE.test(title);

// The same rule as a MongoDB filter, so jobs already in the database are hidden too
export const ALLOWED_TITLE_FILTER = { $and: [{ title: ALLOWED_TITLE }, { title: { $not: EXCLUDED_TITLE } }] };
