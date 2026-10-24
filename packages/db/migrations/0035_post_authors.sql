-- A post's authors, in the order its byline names them. The post keeps who its editor has
-- assigned, as user ids (the one who started it, at first); publishing copies them into the
-- revision with the name each had then, so the byline the public reads changes only when the
-- post is published again, and still names someone who has left our team. Names only: no photo,
-- as photos live with the sign-in provider, which we mean to leave.
--
--   posts.authors           ["user_2a…", "user_9f…"]
--   post_revisions.authors  [{"id": "user_2a…", "name": "Sara Adel"}]
ALTER TABLE posts ADD COLUMN authors TEXT NOT NULL DEFAULT '[]' CHECK (
	json_valid(authors) AND json_type(authors) = 'array'
);

-- Posts started before authors were kept were written by whoever started them.
UPDATE posts SET authors = json_array(created_by);

-- Revisions published before name no one: their posts show no byline until published again.
ALTER TABLE post_revisions ADD COLUMN authors TEXT NOT NULL DEFAULT '[]' CHECK (
	json_valid(authors) AND json_type(authors) = 'array'
);
