<!-- Research note, not a decision, and not legal advice. Read 10 December 2026 from primary sources:
     the GDPR, the LOPDGDD, the LSSI-CE, the TRLGDCU and the DSA as consolidated on BOE; EDPB
     Guidelines 05/2020, 2/2019 and 07/2020; WP260 rev.01; the AEPD's Art. 35(4) list and its
     Privacy by Design guide. EUR-Lex refused automated reads, so Directive 2019/770 was read
     through its Spanish transposition. Each application's own privacy text was read from a local
     checkout: `gdalface` c6b64de, `Geonity` 49a44b7, `openred-react` e5a5d48, `citscisort` e5d2b5e,
     `refactored_platform` 0d85487. Production was not read. A DPO or a lawyer confirms everything
     below before it is acted on. -->

# What the law asks of a strict sign-in cutover

**Verdict.** No EU or Spanish rule names an account migration, but the GDPR, read with the EDPB's
guidance, sets a protocol for this one, and the plan meets most of it as long as three things
change. First, the acceptance at the Broker is a **contract**, Art. 6(1)(b), not consent. A "take it
or leave it" acceptance can never be valid consent (Art. 7(4), LOPDGDD Art. 6.3), so the page must
not call it consent. Second, the cross-application Person is two purposes. Authenticating someone and
linking their existing account fit the contract. Knowing that the same person is in two projects
(spec story 55) does not. That needs its own basis and must not be a condition of access. Third,
**keeping a refuser's account intact and unreachable forever is the part most likely to breach the
GDPR**: once the contract ends, processing stops (EDPB 2/2019 §41, Art. 5(1)(e)). Give such accounts
a stated end date. Until that date, people must be able to see, export and erase their data
without signing in. The other duties:

- Before the link, a dedicated notice under Art. 13(3), sent a reasonable period ahead.
- A rewritten privacy notice in every application.
- A DPIA before production, which the AEPD's own list all but requires.
- An Art. 26 arrangement wherever an application has another controller.

The announcement mail is not a commercial communication under the LSSI if it promotes nothing.
Consumer law may add a notice period and a content export. Whether it applies at all is a question
for a lawyer.

**Read on only if** you are writing the cutover announcement, the Broker's terms or a Brokered App's
privacy notice, setting what happens to accounts that never link, scoping the DPIA, or adding an
application whose controller is not the foundation.

## What the repository and the applications say

- **The premise is not yet recorded.** The spec keeps existing sign-ins "with no sunset date"
  (stories 29 and 30), and so does ADR-0007. A strict cutover is the decision ADR-0024 waits for.
  Its record is where the dates and the treatment of refusers belong.
- **Controller.** The spec says "the applications integrated here are Ibercivis's own". Four
  privacy texts name Fundación Ibercivis as the data controller: LostAtNight, Geonity, CitSciSort and
  the Observatorio. OpenRed's names the foundation only as developer and contact. LostAtNight's
  research lead belongs to another institution. No text names a co-controller or a DPO. Each gives
  a contact address.
- **Legal basis as stated today.**

  | Application | Account | Other purposes |
  |---|---|---|
  | LostAtNight | contract, 6(1)(b) | contributions: research in the public interest or consent |
  | CitSciSort | contract | legitimate interest; consent for newsletters |
  | Observatorio | contract | consent; legitimate interest |
  | Geonity | **consent, given at registration** | legitimate interest |
  | OpenRed | none stated | none stated |

- **Minors.** LostAtNight and the Observatorio admit people under 14 through a guardian. Geonity
  forbids registration under 14.
- **Retention.** Every text keeps account data "while the account is active". Several keep
  contributions anonymised or pseudonymised after deletion.
- **What is already built.** CitSciSort gates every endpoint on accepted terms and privacy versions,
  and that is a ready re-acceptance mechanism. ADR-0018 already requires a page that asks before
  any link is written.

## Obligations

**R** marks what the law requires, **G** what guidance or good practice asks, and **?** what holds
only if a condition a lawyer has to confirm is true.

### Legal basis

1. **R — Name a basis per purpose, before processing starts.** Use Art. 6(1)(b) for authenticating
   through the Broker and for the Account Link. It has to pass the EDPB's test of being "objectively
   necessary" to each service the person signed up for. EDPB 2/2019 §§30, 37; CJEU C-252/21
   *Meta v Bundeskartellamt*, ECLI:EU:C:2023:537, §98 ("objectively indispensable").
2. **R — Do not present the terms acceptance as consent to processing.** Bundling acceptance of terms
   with consent is presumed not free (Art. 7(4), Recital 43; EDPB 05/2020 §§26–31). The contract
   cannot be made conditional on consent to unrelated purposes (LOPDGDD Art. 6.3). When processing
   is necessary for the contract, consent is the wrong basis (EDPB 05/2020 §31).
3. **R — Cross-application correlation gets its own basis and is not a condition of access.**
   Recognising one person across projects is for the foundation's wider aims, not for any one
   application's service. That rules out 6(1)(b) (EDPB 2/2019 §37). It needs one of:
   - legitimate interest, 6(1)(f), with a written balancing test and a working right to object
     (Art. 21);
   - consent given separately and freely refusable (C-252/21 §150).

   One shared Person Identifier makes the correlation possible whether or not it is used. The DPIA
   (item 18) has to address that.
4. **R — Document the compatibility test** for reusing an existing account's address to link it
   (Art. 6(4)). WP260 §47 recommends publishing it.
5. **R, Geonity — Re-base openly.** Its notice names consent as the basis for the account. A
   controller "cannot swap from consent to other lawful bases" silently or after the fact. A change
   of basis is notified under Arts. 13 and 14 (EDPB 05/2020 §§120–123).

### Information

6. **R — Inform before the linking begins** about the new purpose, with the Art. 13(2) information
   (Art. 13(3)). "A reasonable period should occur between the notification and the processing
   commencing". The less expected the change, the longer that period (WP260 §48).
7. **R — Rewrite every application's privacy notice** to cover:
   - the Broker as a source and a recipient;
   - Google and GitHub as independent controllers of their own sign-in;
   - the new purpose and its basis;
   - what happens to an account that never links, and for how long;
   - how to exercise rights without signing in.

   It must be clear and plain, all the more for children (Art. 12(1)). The LOPDGDD allows a first
   layer with a link to the rest (Art. 11).
8. **G — The announcement is its own mail, not a newsletter item, sent "well in advance"**, and it
   says what the change does to the reader (WP260 §§29–31). A note asking readers to check the
   policy for changes is "insufficient" and "unfair" (WP260 §29).
9. **R if the mail promotes — Keep it purely informative.** The LSSI defines a commercial
   communication as one "dirigida a la promoción" (Annex, f). Its Art. 21 bars unsolicited ones,
   so a service notice falls outside it. If the mail promotes anything at all, it needs prior
   consent or the Art. 21.2 regime, and an opt-out in every mail.
10. **R? — Notify the change of terms under the DSA**, wherever an application hosts users' content
    and so is an intermediary service: Reg. (EU) 2022/2065 Art. 14(2).

### Contract and consumer law

11. **R? — Give reasonable notice before ending access.** For a refuser, the cutover ends an
    indefinite contract. A term letting the trader do that "sin previa notificación con antelación
    razonable" is unfair (TRLGDCU Art. 85.4). Unilateral modification needs valid reasons stated
    in the contract (Art. 85.3). Asking for acceptance avoids the second rule but not the first.
12. **R? — The digital-content rules, if they apply.** They cover services paid with personal data
    (TRLGDCU Art. 59.4; Dir. 2019/770 Art. 3(1)), and only contracts made from 1 January 2022.
    They require:
    - notice on a durable medium, a reasonable time ahead (Art. 126(d));
    - a right to terminate within 30 days (Art. 126 bis; Dir. 2019/770 Art. 19);
    - on termination, the user's non-personal content handed back free, in a common
      machine-readable format (Art. 119 ter.5(d)–(e); Dir. 2019/770 Art. 16).

    **G** either way: a self-service export before the cutover date covers this item, Art. 20 and
    item 15.

### Roles

13. **R — Record the Broker** and the cross-application purpose in the register of processing
    (Art. 30). With one controller, no Art. 26 or Art. 28 agreement is needed between the Broker
    and the applications.
14. **R? — Agree controller roles wherever an application is not the foundation's alone.** The
    foundation uses the Person for its own purpose, so it is a controller, not a processor. An
    entity that uses another's tool for its own purposes is likely a joint controller (EDPB 07/2020
    §§65–67, citing *Fashion ID* C-40/17 and *Wirtschaftsakademie* C-210/16). That calls for an Art.
    26 arrangement, with its essence published (Art. 26(2)). People can exercise their rights
    against either controller (Art. 26(3)).

### People who refuse, and accounts that never link

15. **R — Rights stay exercisable without the Broker**: access, erasure and portability (Arts. 15,
    17 and 20), answered within one month (Art. 12(3)). The controller must make that easy (Art.
    12(2)). Any identity check must be proportionate (Art. 12(6)), and a request from the
    registered address is the usual one. Refusers, accounts under another address and accounts
    whose address was never confirmed are in the same legal position.
16. **R — Set an end date for unreachable accounts.** When a 6(1)(b) contract ends, "the controller
    will need to stop processing", and switching to a new basis then is "generally unfair" (EDPB
    2/2019 §41). Keeping the account indefinitely conflicts with Art. 5(1)(e) and with each
    notice's "while the account is active". The rules for the period:
    - A reasonable window in which to change one's mind is defensible. Announce it.
    - At its end, erase or anonymise the account data.
    - Contributions follow each application's existing retention rule. Research retention leans
      on Art. 89 and Art. 5(1)(e).
    - Erased data is blocked, not destroyed at once, for the limitation period (LOPDGDD Art. 32).
17. **G — Delete local password hashes** once a rollback window ends. A credential nobody can use
    serves no purpose (Art. 5(1)(c) and (e)). It is also a liability if a breach exposes it.

### DPIA, minors and security

18. **R, very likely — Run a DPIA before production** (Art. 35(1)). The AEPD's list requires one "en
    la mayoría de los casos" when two of its criteria meet, and this processing meets three:
    - unique identifiers that identify users across online services (criterion 3);
    - linking records from processing done for different purposes (criterion 8);
    - children under 14 (criterion 9).

    The AEPD's Privacy by Design guide (October 2019, p. 37) says the data flows of federated
    identity "deben ser analizados mediante una evaluación de impacto". The same guide names
    blocking correlation as a design pattern. A per-application identifier is the alternative the
    DPIA has to weigh against ADR-0002.
19. **R — Get a guardian's consent wherever a step relies on consent from someone under 14.**
    Consent from a minor counts only from age 14, and below it the guardian gives it (LOPDGDD
    Art. 7; GDPR Art. 8). A guardian-registered account may carry the guardian's address. Linking it
    then attaches a child's account to the guardian's Person.
20. **G — Revoke sessions and tokens on the cutover date, and say so in the notice.** No article
    names the step. Art. 32 and Art. 5(1)(f) require measures that fit the risk, and a closed
    sign-in that leaves a never-expiring API token working, as CitSciSort's does, has not closed.
    The announcement is also a phishing template. Put no sign-in link in it, and authenticate the
    sending domain.

## Open points for a DPO or a lawyer

- **Who controls each application.** OpenRed's text names no controller. Does a research partner
  decide purposes in any application? Item 14 turns on the answer.
- **Is the Person contract-necessary at all?** Is one identity across applications indispensable to
  each application's service? Or does only the authentication fit 6(1)(b), with the Account Link and
  the correlation on another basis? Item 3 is this plan's weakest point.
- **Geonity's re-basing** from consent (item 5), and whether OpenRed has ever stated a basis.
- **Consumer law at all.** Is a non-profit foundation running free citizen-science services a
  "trader" (TRLGDCU Art. 4)? Are these services paid with data, or is the data used only to supply
  the service, which excludes them (Art. 59.4)? Items 11 and 12 depend on both answers.
- **The notice period and the retention window.** No rule fixes either. WP260 says longer for less
  expected changes, and consumer law gives 30 days to terminate. Choosing them is a judgment, and
  the DPIA should record it.
- **Minors.** Can someone under 14 accept the contract? That is Spanish civil law, not data
  protection. And how is a guardian-registered account linked?
- **DSA status** of each application that publishes users' content (item 10).
- **Whether a DPO is mandatory** (GDPR Art. 37(1); LOPDGDD Art. 34). None is named.
- **Transfers.** Google and GitHub as Identity Sources were not examined here.
- **AEPD guidance.** None was found on account migrations or single sign-on beyond the two
  documents cited.

## Sources

- GDPR, Reg. (EU) 2016/679: https://eur-lex.europa.eu/eli/reg/2016/679/oj; Spanish text on BOE,
  https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-80807
- LOPDGDD, LO 3/2018, Arts. 6, 7, 11, 32 and 34: https://www.boe.es/buscar/act.php?id=BOE-A-2018-16673
- LSSI-CE, Ley 34/2002, Art. 21 and Annex (f): https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758
- TRLGDCU, RDL 1/2007, Arts. 4, 59.4, 85, 119 ter, 126 and 126 bis:
  https://www.boe.es/buscar/act.php?id=BOE-A-2007-20555
- Directive (EU) 2019/770, Arts. 3, 16 and 19: https://eur-lex.europa.eu/eli/dir/2019/770/oj
- DSA, Reg. (EU) 2022/2065, Art. 14: https://www.boe.es/buscar/doc.php?id=DOUE-L-2022-81573
- EDPB Guidelines 05/2020 on consent, v1.1:
  https://www.edpb.europa.eu/system/files/documents/files/file1/edpb_guidelines_202005_consent_en.pdf
- EDPB Guidelines 2/2019 on Art. 6(1)(b), v2.0:
  https://www.edpb.europa.eu/sites/default/files/files/file1/edpb_guidelines-art_6-1-b-adopted_after_public_consultation_en.pdf
- EDPB Guidelines 07/2020 on controller and processor, v2.1:
  https://www.edpb.europa.eu/system/files/2023-10/EDPB_guidelines_202007_controllerprocessor_final_en.pdf
- WP260 rev.01, Guidelines on transparency, endorsed by the EDPB:
  https://ec.europa.eu/newsroom/article29/redirection/document/51025
- AEPD, list of processing requiring a DPIA (Art. 35(4)): https://www.aepd.es/documento/listas-dpia-es-35-4.pdf
- AEPD, Guía de Privacidad desde el Diseño: https://www.aepd.es/guias/guia-privacidad-desde-diseno.pdf
- CJEU C-252/21, *Meta Platforms v Bundeskartellamt*, 4 July 2023, ECLI:EU:C:2023:537. The
  paragraph numbers were not re-read for this note.
