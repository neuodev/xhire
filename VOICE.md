# Voice

How Xhire speaks, in Arabic and English. Arabic is the default locale, so it is written first
and English is adapted from it. Neither is translated word for word from the other. The copy
lives in `ar.json` and `en.json`: web's in `web/messages/`, the emails' in `email/src/messages/`.

## Positioning

- **What we believe:** ATS is dead. Hiring software shouldn't track the work anymore; it
  should do it, end to end. This is the line we open with when there is room for a stance.
- **What we are:** the AI hiring agent for recruiters.
- **What we don't market:** where we sell or which languages we speak. Copy never names a
  country or region as our market (Egypt, the Gulf, MENA) and never sells Arabic or English
  as a feature, alone or together ("in Arabic and English"). The promise is speed and the best
  hire; region and language are not part of it. What a screen needs to work is not marketing
  and stays: the locale switch, a candidate's interview language, a sample job in Cairo.
- **What we promise:** speed. A job posted today is filled this week.
- **What speed buys:** the best candidate, not the first one who is good enough. Companies
  settle because hiring is slow; we take away the reason to settle.
- **Where we sit:** after the job boards, not against them. They bring the applicants; we
  do the work an ATS only tracks, and tell the recruiter who to hire.

## Brand lines

|         | Arabic                                                                                                         | English                                                                                                                  |
| ------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Slogan  | انشر الوظيفة دلوقتي وعيّن في نفس الأسبوع                                                                       | Post today. Hire this week.                                                                                              |
| Tagline | إكس هاير بيفرز، ويختبر، ويعمل إنترفيو مع كل المتقدمين، عشان تعيّن الأحسن، مش أول واحد ينفع.                     | Xhire screens, tests and interviews applicants the moment they apply, so you hire the best, not the first who's good enough. |

They are `home.slogan` and `home.tagline`, and the page title and description repeat them.
They are the only lines that speak fully in Egyptian Arabic (see below).

## The product, as copy describes it

- **Four stages, always by these names:** candidate analysis (تحليل المرشح), screening
  interview (المقابلة المبدئية), assessment (الاختبار العملي), technical interview (المقابلة
  التقنية). Never "screening call", "technical task" or a bare "interview" for a stage.
- **Every interview is a live video interview**, recorded, with a report. Never "voice
  interview", "call" for the stage, or "phone screen": the candidate sits in a meeting with our
  agent, camera on. Inside the meeting's own controls "call" is fine ("اخرج من المكالمة").
- **Every applicant at once.** We interview all of them at the same time; nobody waits for a
  slot. Scale is "hundreds", not an exact count ("300", "fifty at once") a reader stops on.
- **Each stage by what the recruiter gets**, not how it works: "You never open a CV that
  doesn't fit", "You see who can actually do it", "You only meet the finalists".
- **Where jobs are shared:** LinkedIn, Wuzzuf, social media, WhatsApp or a careers page.

## Principles

1. **Say what we do, not how it feels.** Name the action and the time ("interviews applicants
   the moment they apply"), never an adjective ("smarter", "faster", "seamless", "the future of
   hiring"). Anyone can claim an adjective.
2. **Speed always comes with quality.** We are fast so the recruiter gets the best, not so
   they hire carelessly.
3. **Short and direct.** One idea per sentence. Confidence comes from the claim, not from
   exclamation marks.
4. **One reader, one voice.** When the product speaks it is "we" (لم نتمكن من الوصول إلى
   ال Agent). Our agent is "the assistant" in English and "ال Agent" in Arabic, the English word
   after the article, never "المساعد". English addresses the reader as "you"; Arabic does not
   (see "Who speaks" below).
5. **The recruiter's words.** No startup or HR jargon a recruiter wouldn't say ("design
   partner", "ICP", "pipeline velocity"): say what happens ("Want in on the private beta?").
6. **Cut until it would break.** One line per stage; a paragraph that explains how goes, the
   claim stays. Never use the same word twice in a line ("track the work… do it", not "…do
   the work").
7. **The product, not the founder.** Copy about Xhire sells Xhire: no founder background,
   past employers or credentials.

## Arabic

### The 80/20 rule

Product copy is about 80% simple modern standard Arabic and 20% Egyptian. The standard
Arabic reads cleanly in Cairo, Riyadh and Dubai alike; the Egyptian makes it sound like a
person rather than a government form.

The Egyptian goes where a person would naturally speak:

- **Placeholders** that sample what a recruiter types: "محتاجين مهندس برمجيات أول في القاهرة".
- **Warm moments**, such as empty states and nudges: "خلّي ال Agent يكتبها معك", "ارجع لنا
  قريبًا", "وتقدر تنسخه مرة ثانية".
- **Everyday words** where the standard one sounds stiff: "قدّم على", "رقم الموبايل", "من
  المكتب".

Labels, buttons, errors and settings stay in standard Arabic.

Light markers (خلّي، تقدر، محتاجين، موبايل) are fine anywhere in product copy. Heavy ones
(مفيش، عشان، دلوقتي، لسه، بتاع، ده، دي، مش) belong to the brand lines alone.

### Who speaks

Arabic copy does not point at the reader with "you" (أنت، ـك، تقدر): it names the thing, or
speaks as "we". What belongs to the reader is named as they would name it, in the first person.

- **Labels, titles and buttons:** first person. "طلبي"، "رصيدي"، "حسابي"، "عنّي"، "إكمال
  ملفي"، "عرض طلبي", never "طلبك" or "رصيدك".
- **Sentences:** the thing, or "we". "المكالمة جاهزة، ومتاحة في أي وقت قبل…" (not "مكالمتك
  جاهزة. تقدر تبدأها…"); "الرصيد لم يعد يكفي… حتى يُضاف رصيد"; "نرشّح الوظائف المناسبة" (not
  "نرشّحك").
- **Good news is the exception:** say it to the reader. "أنت في قائمة الانتظار".
- **Kept as they are:** instructions and errors in the imperative ("اختر صورة أصغر", "اكتب
  رقم الموبايل"), and verbs that read as "I" as well as "you" ("قدّمت على الوظيفة"،
  "رفعت"). The brand lines keep their Egyptian address.

### Stiff to natural

| Avoid                                    | Write                                              | Why                                                 |
| ---------------------------------------- | -------------------------------------------------- | --------------------------------------------------- |
| احفظ، انشر، أرسل (on a button)           | حفظ، نشر، إرسال                                    | A product button names its action. Only a landing call to action, inviting the reader, stays a command: "سجّل في قائمة الانتظار". |
| أدخل                                     | اكتب                                               | It is what the reader actually does in a field.     |
| أفلت سيرتك الذاتية هنا                   | اسحب سيرتك الذاتية إلى هنا                         | "أفلت" is a translation of "drop".                  |
| أبقِ نسختي                               | الاحتفاظ بنسختي                                    | Nobody says "أبقِ".                                 |
| تعذّر الوصول…، حاول مرة أخرى            | لم نتمكن من الوصول…، جرّب مرة ثانية               | We own the failure, in words people use.            |
| يجب ألا يزيد حجم سيرتك الذاتية عن 5 ميجابايت | سيرتك الذاتية أكبر من 5 ميجابايت. اختر ملفًا أصغر. | Say what is wrong, then what to do.                 |
| لم تعد هذه الوظيفة تستقبل طلبات           | انتهى التقديم على هذه الوظيفة                      | Shorter, and the way people say it.                 |
| رقم الهاتف، من المقر                     | رقم الموبايل، من المكتب                            | The everyday word.                                  |
| قابِل (the verb, for an interview)       | مقابلة عمل                                         | The verb reads as meeting someone socially.         |
| وظّف أفضل مرشح…، وليس أول من…            | Rewrite the idea in Arabic                         | "وليس" contrasts are a sign of a word-for-word translation. |

### Mechanics

- The name is إكس هاير in Arabic copy and Xhire in English: one word, capital X, wherever
  people read it (copy, docs, comments, alt text, titles). Never xhire, XHire, X-hire or
  X hire. Code keeps it lower case: package names (`@xhire/common`), identifiers, topics,
  domains and emails (`xhire.net`, `support@xhire.net`). The logo's wordmark is drawn in
  lower case by design; that is artwork, not text.
- Mark vowels only where a word could be misread: عيّن (not عين, "eye"), مَن (not مِن).
- Use Arabic punctuation (، ؛), but regular double quotes ("…") for quotes, as in English;
  never guillemets (« »).
- Numbers use Western digits (5, 404), as across the product.
- A Latin run that must read left to right inside Arabic (a phone number) starts with a
  left-to-right mark (`‎`).
- Product and format names stay in Latin script: GitHub, LinkedIn, PDF, React.
- Technical terms and job titles stay in English, as engineers say them: Backend, Frontend,
  Full-stack, Mobile, DevOps, AI, Machine learning, NLP, System design, Database, Senior Software
  Engineer. Never transliterated (الباك إند) or translated (تعلّم الآلة).

## English

- Adapt the Arabic idea; don't translate the Arabic sentence. "انشر الوظيفة دلوقتي وعيّن في
  نفس الأسبوع" became "Post today. Hire this week.", not "Post the job now and hire in the same
  week".
- Plain words, sentence case, no exclamation marks.

## Before you ship a string

- It exists in both `ar.json` and `en.json`.
- Read the Arabic aloud: would a recruiter in Cairo say it, and would one in Riyadh read it
  without stumbling?
- No heavy Egyptian marker outside the brand lines.
- It doesn't sell a region or a language (see "Positioning").
- Stages and interviews are named as in "The product, as copy describes it".
- It names an action or a time, not an adjective.
