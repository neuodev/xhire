# Micropub

Other apps write and publish our blog's posts through [Micropub](https://www.w3.org/TR/micropub/),
the W3C's standard for posting to a site: Xsocial, or any client that speaks it. A post written
this way is the same as one written in /admin/blog: the same drafts, versions, authors and cache.

## Connecting a client

1. In /admin/blog/tokens, make a publishing token named for the app (`Xsocial`). It is shown
   once: copy it into the app. It writes as the staff member who made it, while they are staff,
   until it is revoked.
2. Give the app the endpoint, `https://xhire.net/micropub`, or just `https://xhire.net`: the home
   page and the blog answer with `Link: </micropub>; rel="micropub"`, which clients look for.
   `q=config` names the media endpoint, `https://xhire.net/micropub/media`.
3. The app sends the token as `Authorization: Bearer xb_…`, or as a form's `access_token`, never
   both. There is no IndieAuth sign-in: the app takes the token as given.

Locally, the same paths on `http://localhost:3000`, with a token made there.

## Writing a post

A create is an h-entry, form-encoded or JSON:

| Property                | The post's                                                         |
| ----------------------- | ------------------------------------------------------------------ |
| `name`                  | title                                                              |
| `summary`               | description                                                        |
| `content`               | body: Markdown text, our MDX (the editor's components); HTML is refused |
| `category`              | tags, up to 5                                                      |
| `featured`, else `photo`| preview image: an address the media endpoint gave                 |
| `mp-slug`               | slug; made from `name` when left out, needed for an Arabic name    |
| `post-status`           | `draft`, or `published` (the default)                              |
| `published`             | when it goes public, with its offset; a later date schedules it   |

Other properties are ignored. A published post needs a name, content and a preview image.

```sh
curl -i https://xhire.net/micropub -H "Authorization: Bearer xb_…" \
  -d h=entry -d name="Hiring in a week" -d content="We hire **in a week**." \
  -d featured=https://assets.xhire.net/blog/media/8c2e….png -d published=2026-11-02T09:00:00+02:00
→ 201, Location: https://xhire.net/blog/hiring-in-a-week
```

**Languages.** A post holds a text per language. The language is the request's `lang` (`ar` or
`en`; a JSON h-entry's top-level `"lang"`), else Arabic when the name or content has Arabic
letters, else English. A create at a slug that has a post in another language adds that language
to it, and its writer to its authors; one in a language it has is refused: update it instead.

## Updating and deleting

An update is JSON, naming the post by its address, and its language when it has two:

```json
{ "action": "update", "url": "https://xhire.net/blog/hiring-in-a-week", "lang": "en",
  "replace": { "name": ["Hiring in five days"] },
  "add": { "category": ["ai"] },
  "delete": { "category": ["draft"] } }
```

- `replace` takes any property above; `add` and per-value `delete` only categories; `delete` as a
  list empties properties whole (`["featured"]`), never the slug, status or date.
- A public post is published again with the change; `post-status: draft` takes it off the blog.
- Answers 204, or 201 with the new address when `mp-slug` changed.

`{ "action": "delete", "url": … }` deletes the post, every language and version, for good:
there is no undelete.

## Images

Upload first, then name the address in `featured` or `photo`:

```sh
curl -i https://xhire.net/micropub/media -H "Authorization: Bearer xb_…" -F file=@cover.png
→ 201, Location: https://assets.xhire.net/blog/media/8c2e….png
```

PNG, JPEG, WebP, GIF or SVG, up to 5 MB, as in the editor, whose library lists them too. Images
inside `content` are Markdown images at any address.

## Reading

- `GET /micropub?q=config`: the media endpoint, and the queries answered.
- `GET /micropub?q=source&url=…`: a post's draft as an h-entry, in `lang` or its first language;
  `properties[]=name` for some properties only.
- `GET /micropub?q=source`: every post, last changed first, an item per language; `limit` up to
  100 (20 by default), `lang` for one language.
- `q=syndicate-to` answers an empty list: we syndicate nowhere.

## Errors

A refusal is `{ "error", "error_description" }`, the description saying what to change, before
anything is written: 400 `invalid_request` (a wrong property, a post that cannot be published
and why: "Not published. en: send featured."), 401 `unauthorized` (no token, an unknown or
revoked one), 403 `forbidden` (its maker is no longer staff).

The code, in web: `src/app/micropub/`, reading requests in `src/micropub/` (tested whole),
running them in `src/server/micropub.ts`, over the editor's own writing in
`src/server/writing.ts`.
