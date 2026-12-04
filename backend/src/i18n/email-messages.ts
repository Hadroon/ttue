import type { Language } from "./language";

// Texts of every email the backend sends, per language. {name}-style placeholders are filled by format();
// values are escaped by the builders, so these strings are plain text (no HTML).
// Hungarian, German, Italian, French and Spanish address the reader informally (te, du, tu, tu, tú), like the rest of the site.

export interface EmailTexts {
  /** Puts a title in quotation marks */
  quote: (title: string) => string;
  greeting: string;
  reset: {
    subject: string; intro: string; openWithin: string; linkText: string; linkNote: string; ignore: string;
  };
  verification: {
    subject: string; welcome: string; openWithin: string; linkText: string; linkNote: string; ignore: string;
  };
  alreadyRegistered: {
    subject: string; intro: string; signInAt: string; signInLink: string; forgot: string; ignore: string;
  };
  notification: {
    reply: { subject: string; lead: string; linkLabel: string; why: string };
    ideaAuthor: { subject: string; lead: string; linkLabel: string; why: string };
    comment: { subject: string; leadChallenge: string; leadIdea: string; leadDraft: string; linkLabel: string };
    idea: { subject: string; lead: string; linkLabel: string };
    proposalSubmitted: { subject: string; lead: string; linkLabel: string; why: string };
    proposalAccepted: { subject: string; lead: string };
    proposalRejected: { subject: string; lead: string };
    proposalResolved: { linkLabel: string; why: string };
    draftUpdated: { subject: string; lead: string; linkLabel: string };
    following: string;
    footer: string;
    unsubscribeText: string;
    unsubscribeLink: string;
    unsubscribeAfter: string;
  };
}

export const EMAIL_MESSAGES: Record<Language, EmailTexts> = {
  en: {
    quote: (title) => `"${title}"`,
    greeting: "Hi {name},",
    reset: {
      subject: "Reset your Time to unite Earth password",
      intro: "Someone (hopefully you) asked to reset the password for your Time to unite Earth account.",
      openWithin: "Open this link within 1 hour to choose a new password:",
      linkText: "Choose a new password",
      linkNote: "(the link is valid for 1 hour).",
      ignore: "If you didn't ask for this, you can ignore this email; your password won't change.",
    },
    verification: {
      subject: "Confirm your email for Time to unite Earth",
      welcome: "Welcome to Time to unite Earth!",
      openWithin: "Open this link within 24 hours to confirm your email and choose your username and password:",
      linkText: "Confirm your email and finish signing up",
      linkNote: "(the link is valid for 24 hours).",
      ignore: "If you didn't try to sign up, you can ignore this email.",
    },
    alreadyRegistered: {
      subject: "You already have a Time to unite Earth account",
      intro: "Someone (hopefully you) tried to sign up for Time to unite Earth with this email address, but it already has an account.",
      signInAt: "Sign in at {url}.",
      signInLink: "Sign in",
      forgot: "If you've forgotten your password, use \"Forgot password?\" in the sign-in window. If the account was created with Google, you can also sign in with Google.",
      ignore: "If this wasn't you, you can ignore this email.",
    },
    notification: {
      reply: {
        subject: "{actor} replied to your comment on {title}",
        lead: "{actor} replied to your comment on {title}:",
        linkLabel: "View the reply",
        why: "someone replied to your comment",
      },
      ideaAuthor: {
        subject: "New comment on your idea in {title}",
        lead: "{actor} commented on your idea {idea} in {title}:",
        linkLabel: "View the comment",
        why: "you posted this idea",
      },
      comment: {
        subject: "New comment on {title}",
        leadChallenge: "{actor} commented on {title}:",
        leadIdea: "{actor} commented on the idea {idea} in {title}:",
        leadDraft: "{actor} commented on the draft bill for {title}:",
        linkLabel: "View the comment",
      },
      idea: {
        subject: "New idea on {title}",
        lead: "{actor} shared a new idea on {title}: {idea}",
        linkLabel: "Read the idea",
      },
      proposalSubmitted: {
        subject: "New change proposal for your draft bill on {title}",
        lead: "{actor} proposed a change to your draft bill for {title}:",
        linkLabel: "Review the proposal",
        why: "you created this draft bill",
      },
      proposalAccepted: {
        subject: "Your change proposal on {title} was accepted",
        lead: "{actor} accepted your proposed change to the draft bill for {title}. It now begins:",
      },
      proposalRejected: {
        subject: "Your change proposal on {title} was rejected",
        lead: "{actor} rejected your proposed change to the draft bill for {title}. You proposed:",
      },
      proposalResolved: { linkLabel: "View the draft bill", why: "you proposed this change" },
      draftUpdated: {
        subject: "The draft bill for {title} was updated",
        lead: "{actor} accepted a change by {proposer} to the draft bill for {title}. It now begins:",
        linkLabel: "Read the draft bill",
      },
      following: "you follow this challenge",
      footer: "You are receiving this because {why}.",
      unsubscribeText: "To stop these emails, unsubscribe here: {url}",
      unsubscribeLink: "Unsubscribe",
      unsubscribeAfter: " from notification emails.",
    },
  },
  hu: {
    quote: (title) => `„${title}”`,
    greeting: "Szia {name}!",
    reset: {
      subject: "Új jelszó a Time to unite Earth-fiókodhoz",
      intro: "Valaki (remélhetőleg te) a Time to unite Earth-fiókod jelszavának visszaállítását kérte.",
      openWithin: "Nyisd meg ezt a linket 1 órán belül, és válassz új jelszót:",
      linkText: "Új jelszó választása",
      linkNote: "(a link 1 óráig érvényes).",
      ignore: "Ha nem te kérted, nyugodtan hagyd figyelmen kívül ezt az e-mailt; a jelszavad nem változik.",
    },
    verification: {
      subject: "Erősítsd meg az e-mail-címed a Time to unite Earth-höz",
      welcome: "Üdv a Time to unite Earth-ön!",
      openWithin: "Nyisd meg ezt a linket 24 órán belül, hogy megerősítsd az e-mail-címed, és kiválaszd a felhasználóneved és a jelszavad:",
      linkText: "E-mail-cím megerősítése és a regisztráció befejezése",
      linkNote: "(a link 24 óráig érvényes).",
      ignore: "Ha nem te próbáltál regisztrálni, nyugodtan hagyd figyelmen kívül ezt az e-mailt.",
    },
    alreadyRegistered: {
      subject: "Már van Time to unite Earth-fiókod",
      intro: "Valaki (remélhetőleg te) ezzel az e-mail-címmel próbált regisztrálni a Time to unite Earth-re, de ehhez a címhez már tartozik fiók.",
      signInAt: "Jelentkezz be itt: {url}.",
      signInLink: "Jelentkezz be",
      forgot: "Ha elfelejtetted a jelszavad, használd a bejelentkezési ablakban az „Elfelejtett jelszó?” lehetőséget. Ha a fiókot Google-lel hoztad létre, Google-lel is bejelentkezhetsz.",
      ignore: "Ha nem te voltál, nyugodtan hagyd figyelmen kívül ezt az e-mailt.",
    },
    notification: {
      reply: {
        subject: "{actor} válaszolt a hozzászólásodra itt: {title}",
        lead: "{actor} válaszolt a hozzászólásodra itt: {title}",
        linkLabel: "Válasz megtekintése",
        why: "valaki válaszolt a hozzászólásodra",
      },
      ideaAuthor: {
        subject: "Új hozzászólás az ötletedhez itt: {title}",
        lead: "{actor} hozzászólt az ötletedhez ({idea}) itt: {title}",
        linkLabel: "Hozzászólás megtekintése",
        why: "te küldted be ezt az ötletet",
      },
      comment: {
        subject: "Új hozzászólás itt: {title}",
        leadChallenge: "{actor} hozzászólt itt: {title}",
        leadIdea: "{actor} hozzászólt egy ötlethez ({idea}) itt: {title}",
        leadDraft: "{actor} hozzászólt a törvénytervezethez itt: {title}",
        linkLabel: "Hozzászólás megtekintése",
      },
      idea: {
        subject: "Új ötlet itt: {title}",
        lead: "{actor} új ötletet osztott meg itt: {title}. Az ötlet: {idea}",
        linkLabel: "Ötlet elolvasása",
      },
      proposalSubmitted: {
        subject: "Új módosító javaslat a törvénytervezetedhez itt: {title}",
        lead: "{actor} módosítást javasolt a törvénytervezetedhez itt: {title}",
        linkLabel: "Javaslat áttekintése",
        why: "te hoztad létre ezt a törvénytervezetet",
      },
      proposalAccepted: {
        subject: "Elfogadták a módosító javaslatodat itt: {title}",
        lead: "{actor} elfogadta a törvénytervezethez javasolt módosításodat itt: {title}. A szöveg most így kezdődik:",
      },
      proposalRejected: {
        subject: "Elutasították a módosító javaslatodat itt: {title}",
        lead: "{actor} elutasította a törvénytervezethez javasolt módosításodat itt: {title}. Ezt javasoltad:",
      },
      proposalResolved: { linkLabel: "Törvénytervezet megtekintése", why: "te javasoltad ezt a módosítást" },
      draftUpdated: {
        subject: "Frissült a törvénytervezet itt: {title}",
        lead: "{actor} elfogadta {proposer} módosítását a törvénytervezetben itt: {title}. A szöveg most így kezdődik:",
        linkLabel: "Törvénytervezet elolvasása",
      },
      following: "követed ezt a kihívást",
      footer: "Azért kapod ezt az e-mailt, mert {why}.",
      unsubscribeText: "Ha nem szeretnél több ilyen e-mailt, itt iratkozhatsz le: {url}",
      unsubscribeLink: "Iratkozz le",
      unsubscribeAfter: " az értesítő e-mailekről.",
    },
  },
  de: {
    quote: (title) => `„${title}“`,
    greeting: "Hallo {name},",
    reset: {
      subject: "Neues Passwort für dein Time to unite Earth-Konto",
      intro: "Jemand (hoffentlich du) hat angefordert, das Passwort deines Time to unite Earth-Kontos zurückzusetzen.",
      openWithin: "Öffne diesen Link innerhalb von 1 Stunde, um ein neues Passwort zu wählen:",
      linkText: "Neues Passwort wählen",
      linkNote: "(der Link ist 1 Stunde gültig).",
      ignore: "Wenn du das nicht angefordert hast, kannst du diese E-Mail ignorieren; dein Passwort bleibt unverändert.",
    },
    verification: {
      subject: "Bestätige deine E-Mail-Adresse für Time to unite Earth",
      welcome: "Willkommen bei Time to unite Earth!",
      openWithin: "Öffne diesen Link innerhalb von 24 Stunden, um deine E-Mail-Adresse zu bestätigen und deinen Benutzernamen und dein Passwort zu wählen:",
      linkText: "E-Mail-Adresse bestätigen und Registrierung abschließen",
      linkNote: "(der Link ist 24 Stunden gültig).",
      ignore: "Wenn du dich nicht registrieren wolltest, kannst du diese E-Mail ignorieren.",
    },
    alreadyRegistered: {
      subject: "Du hast bereits ein Time to unite Earth-Konto",
      intro: "Jemand (hoffentlich du) wollte sich mit dieser E-Mail-Adresse bei Time to unite Earth registrieren, aber zu ihr gibt es bereits ein Konto.",
      signInAt: "Melde dich hier an: {url}.",
      signInLink: "Melde dich an",
      forgot: "Wenn du dein Passwort vergessen hast, nutze im Anmeldefenster „Passwort vergessen?“. Wenn das Konto mit Google erstellt wurde, kannst du dich auch mit Google anmelden.",
      ignore: "Wenn du das nicht warst, kannst du diese E-Mail ignorieren.",
    },
    notification: {
      reply: {
        subject: "{actor} hat auf deinen Kommentar zu {title} geantwortet",
        lead: "{actor} hat auf deinen Kommentar zu {title} geantwortet:",
        linkLabel: "Antwort ansehen",
        why: "jemand auf deinen Kommentar geantwortet hat",
      },
      ideaAuthor: {
        subject: "Neuer Kommentar zu deiner Idee in {title}",
        lead: "{actor} hat deine Idee {idea} in {title} kommentiert:",
        linkLabel: "Kommentar ansehen",
        why: "du diese Idee eingereicht hast",
      },
      comment: {
        subject: "Neuer Kommentar zu {title}",
        leadChallenge: "{actor} hat {title} kommentiert:",
        leadIdea: "{actor} hat die Idee {idea} in {title} kommentiert:",
        leadDraft: "{actor} hat den Gesetzentwurf zu {title} kommentiert:",
        linkLabel: "Kommentar ansehen",
      },
      idea: {
        subject: "Neue Idee zu {title}",
        lead: "{actor} hat eine neue Idee zu {title} geteilt: {idea}",
        linkLabel: "Idee lesen",
      },
      proposalSubmitted: {
        subject: "Neuer Änderungsvorschlag für deinen Gesetzentwurf zu {title}",
        lead: "{actor} hat eine Änderung an deinem Gesetzentwurf zu {title} vorgeschlagen:",
        linkLabel: "Vorschlag prüfen",
        why: "du diesen Gesetzentwurf erstellt hast",
      },
      proposalAccepted: {
        subject: "Dein Änderungsvorschlag zu {title} wurde angenommen",
        lead: "{actor} hat deine vorgeschlagene Änderung am Gesetzentwurf zu {title} angenommen. Er beginnt jetzt so:",
      },
      proposalRejected: {
        subject: "Dein Änderungsvorschlag zu {title} wurde abgelehnt",
        lead: "{actor} hat deine vorgeschlagene Änderung am Gesetzentwurf zu {title} abgelehnt. Dein Vorschlag:",
      },
      proposalResolved: { linkLabel: "Gesetzentwurf ansehen", why: "du diese Änderung vorgeschlagen hast" },
      draftUpdated: {
        subject: "Der Gesetzentwurf zu {title} wurde aktualisiert",
        lead: "{actor} hat eine Änderung von {proposer} am Gesetzentwurf zu {title} angenommen. Er beginnt jetzt so:",
        linkLabel: "Gesetzentwurf lesen",
      },
      following: "du dieser Herausforderung folgst",
      footer: "Du bekommst diese E-Mail, weil {why}.",
      unsubscribeText: "Wenn du keine solchen E-Mails mehr möchtest, kannst du dich hier abmelden: {url}",
      unsubscribeLink: "Melde dich",
      unsubscribeAfter: " von Benachrichtigungs-E-Mails ab.",
    },
  },
  it: {
    quote: (title) => `«${title}»`,
    greeting: "Ciao {name},",
    reset: {
      subject: "Reimposta la password di Time to unite Earth",
      intro: "Qualcuno (speriamo tu) ha chiesto di reimpostare la password del tuo account Time to unite Earth.",
      openWithin: "Apri questo link entro 1 ora per scegliere una nuova password:",
      linkText: "Scegli una nuova password",
      linkNote: "(il link è valido per 1 ora).",
      ignore: "Se non l'hai chiesto tu, puoi ignorare questa email; la tua password non cambierà.",
    },
    verification: {
      subject: "Conferma la tua email per Time to unite Earth",
      welcome: "Ti diamo il benvenuto su Time to unite Earth!",
      openWithin: "Apri questo link entro 24 ore per confermare la tua email e scegliere nome utente e password:",
      linkText: "Conferma la tua email e completa la registrazione",
      linkNote: "(il link è valido per 24 ore).",
      ignore: "Se non hai provato a registrarti, puoi ignorare questa email.",
    },
    alreadyRegistered: {
      subject: "Hai già un account Time to unite Earth",
      intro: "Qualcuno (speriamo tu) ha provato a registrarsi su Time to unite Earth con questo indirizzo email, ma esiste già un account associato.",
      signInAt: "Accedi qui: {url}.",
      signInLink: "Accedi",
      forgot: "Se hai dimenticato la password, usa «Password dimenticata?» nella finestra di accesso. Se l'account è stato creato con Google, puoi anche accedere con Google.",
      ignore: "Se non eri tu, puoi ignorare questa email.",
    },
    notification: {
      reply: {
        subject: "{actor} ha risposto al tuo commento su {title}",
        lead: "{actor} ha risposto al tuo commento su {title}:",
        linkLabel: "Vedi la risposta",
        why: "qualcuno ha risposto al tuo commento",
      },
      ideaAuthor: {
        subject: "Nuovo commento sulla tua idea in {title}",
        lead: "{actor} ha commentato la tua idea {idea} in {title}:",
        linkLabel: "Vedi il commento",
        why: "hai pubblicato questa idea",
      },
      comment: {
        subject: "Nuovo commento su {title}",
        leadChallenge: "{actor} ha commentato {title}:",
        leadIdea: "{actor} ha commentato l'idea {idea} in {title}:",
        leadDraft: "{actor} ha commentato la proposta di legge per {title}:",
        linkLabel: "Vedi il commento",
      },
      idea: {
        subject: "Nuova idea su {title}",
        lead: "{actor} ha condiviso una nuova idea su {title}: {idea}",
        linkLabel: "Leggi l'idea",
      },
      proposalSubmitted: {
        subject: "Nuova proposta di modifica alla tua proposta di legge su {title}",
        lead: "{actor} ha proposto una modifica alla tua proposta di legge per {title}:",
        linkLabel: "Esamina la proposta",
        why: "hai creato questa proposta di legge",
      },
      proposalAccepted: {
        subject: "La tua proposta di modifica su {title} è stata accettata",
        lead: "{actor} ha accettato la modifica che hai proposto alla proposta di legge per {title}. Ora inizia così:",
      },
      proposalRejected: {
        subject: "La tua proposta di modifica su {title} è stata respinta",
        lead: "{actor} ha respinto la modifica che hai proposto alla proposta di legge per {title}. Avevi proposto:",
      },
      proposalResolved: { linkLabel: "Vedi la proposta di legge", why: "hai proposto questa modifica" },
      draftUpdated: {
        subject: "La proposta di legge per {title} è stata aggiornata",
        lead: "{actor} ha accettato una modifica di {proposer} alla proposta di legge per {title}. Ora inizia così:",
        linkLabel: "Leggi la proposta di legge",
      },
      following: "segui questa sfida",
      footer: "Ricevi questa email perché {why}.",
      unsubscribeText: "Per non ricevere più queste email, annulla l'iscrizione qui: {url}",
      unsubscribeLink: "Annulla l'iscrizione",
      unsubscribeAfter: " alle email di notifica.",
    },
  },
  fr: {
    quote: (title) => `« ${title} »`,
    greeting: "Bonjour {name},",
    reset: {
      subject: "Réinitialise ton mot de passe Time to unite Earth",
      intro: "Quelqu'un (toi, espérons-le) a demandé à réinitialiser le mot de passe de ton compte Time to unite Earth.",
      openWithin: "Ouvre ce lien dans l'heure pour choisir un nouveau mot de passe :",
      linkText: "Choisir un nouveau mot de passe",
      linkNote: "(le lien est valable 1 heure).",
      ignore: "Si tu n'as rien demandé, tu peux ignorer cet e-mail ; ton mot de passe ne changera pas.",
    },
    verification: {
      subject: "Confirme ton e-mail pour Time to unite Earth",
      welcome: "Bienvenue sur Time to unite Earth !",
      openWithin: "Ouvre ce lien dans les 24 heures pour confirmer ton e-mail et choisir ton nom d'utilisateur et ton mot de passe :",
      linkText: "Confirmer mon e-mail et terminer l'inscription",
      linkNote: "(le lien est valable 24 heures).",
      ignore: "Si tu n'as pas essayé de t'inscrire, tu peux ignorer cet e-mail.",
    },
    alreadyRegistered: {
      subject: "Tu as déjà un compte Time to unite Earth",
      intro: "Quelqu'un (toi, espérons-le) a essayé de s'inscrire sur Time to unite Earth avec cette adresse e-mail, mais un compte existe déjà pour elle.",
      signInAt: "Connecte-toi ici : {url}.",
      signInLink: "Connecte-toi",
      forgot: "Si tu as oublié ton mot de passe, utilise « Mot de passe oublié ? » dans la fenêtre de connexion. Si le compte a été créé avec Google, tu peux aussi te connecter avec Google.",
      ignore: "Si ce n'était pas toi, tu peux ignorer cet e-mail.",
    },
    notification: {
      reply: {
        subject: "{actor} a répondu à ton commentaire sur {title}",
        lead: "{actor} a répondu à ton commentaire sur {title} :",
        linkLabel: "Voir la réponse",
        why: "quelqu'un a répondu à ton commentaire",
      },
      ideaAuthor: {
        subject: "Nouveau commentaire sur ton idée dans {title}",
        lead: "{actor} a commenté ton idée {idea} dans {title} :",
        linkLabel: "Voir le commentaire",
        why: "tu as publié cette idée",
      },
      comment: {
        subject: "Nouveau commentaire sur {title}",
        leadChallenge: "{actor} a commenté {title} :",
        leadIdea: "{actor} a commenté l'idée {idea} dans {title} :",
        leadDraft: "{actor} a commenté la proposition de loi pour {title} :",
        linkLabel: "Voir le commentaire",
      },
      idea: {
        subject: "Nouvelle idée sur {title}",
        lead: "{actor} a partagé une nouvelle idée sur {title} : {idea}",
        linkLabel: "Lire l'idée",
      },
      proposalSubmitted: {
        subject: "Nouvelle proposition de modification de ta proposition de loi sur {title}",
        lead: "{actor} a proposé une modification de ta proposition de loi pour {title} :",
        linkLabel: "Examiner la proposition",
        why: "tu as créé cette proposition de loi",
      },
      proposalAccepted: {
        subject: "Ta proposition de modification sur {title} a été acceptée",
        lead: "{actor} a accepté la modification que tu as proposée pour la proposition de loi {title}. Elle commence désormais ainsi :",
      },
      proposalRejected: {
        subject: "Ta proposition de modification sur {title} a été refusée",
        lead: "{actor} a refusé la modification que tu as proposée pour la proposition de loi {title}. Tu avais proposé :",
      },
      proposalResolved: { linkLabel: "Voir la proposition de loi", why: "tu as proposé cette modification" },
      draftUpdated: {
        subject: "La proposition de loi pour {title} a été mise à jour",
        lead: "{actor} a accepté une modification de {proposer} à la proposition de loi pour {title}. Elle commence désormais ainsi :",
        linkLabel: "Lire la proposition de loi",
      },
      following: "tu suis ce défi",
      footer: "Tu reçois cet e-mail parce que {why}.",
      unsubscribeText: "Pour ne plus recevoir ces e-mails, désinscris-toi ici : {url}",
      unsubscribeLink: "Se désinscrire",
      unsubscribeAfter: " des e-mails de notification.",
    },
  },
  es: {
    quote: (title) => `«${title}»`,
    greeting: "Hola, {name}:",
    reset: {
      subject: "Restablece tu contraseña de Time to unite Earth",
      intro: "Alguien (esperamos que tú) ha pedido restablecer la contraseña de tu cuenta de Time to unite Earth.",
      openWithin: "Abre este enlace en la próxima hora para elegir una contraseña nueva:",
      linkText: "Elegir una contraseña nueva",
      linkNote: "(el enlace caduca en 1 hora).",
      ignore: "Si no lo has pedido tú, puedes ignorar este correo; tu contraseña no cambiará.",
    },
    verification: {
      subject: "Confirma tu correo para Time to unite Earth",
      welcome: "¡Te damos la bienvenida a Time to unite Earth!",
      openWithin: "Abre este enlace en las próximas 24 horas para confirmar tu correo y elegir tu nombre de usuario y tu contraseña:",
      linkText: "Confirmar mi correo y terminar el registro",
      linkNote: "(el enlace caduca en 24 horas).",
      ignore: "Si no has intentado registrarte, puedes ignorar este correo.",
    },
    alreadyRegistered: {
      subject: "Ya tienes una cuenta en Time to unite Earth",
      intro: "Alguien (esperamos que tú) ha intentado registrarse en Time to unite Earth con esta dirección de correo, pero ya existe una cuenta con ella.",
      signInAt: "Inicia sesión aquí: {url}.",
      signInLink: "Inicia sesión",
      forgot: "Si has olvidado tu contraseña, usa «¿Olvidaste tu contraseña?» en la ventana de inicio de sesión. Si la cuenta se creó con Google, también puedes iniciar sesión con Google.",
      ignore: "Si no has sido tú, puedes ignorar este correo.",
    },
    notification: {
      reply: {
        subject: "{actor} ha respondido a tu comentario en {title}",
        lead: "{actor} ha respondido a tu comentario en {title}:",
        linkLabel: "Ver la respuesta",
        why: "alguien ha respondido a tu comentario",
      },
      ideaAuthor: {
        subject: "Nuevo comentario en tu idea de {title}",
        lead: "{actor} ha comentado tu idea {idea} en {title}:",
        linkLabel: "Ver el comentario",
        why: "publicaste esta idea",
      },
      comment: {
        subject: "Nuevo comentario en {title}",
        leadChallenge: "{actor} ha comentado en {title}:",
        leadIdea: "{actor} ha comentado la idea {idea} en {title}:",
        leadDraft: "{actor} ha comentado el borrador de ley de {title}:",
        linkLabel: "Ver el comentario",
      },
      idea: {
        subject: "Nueva idea en {title}",
        lead: "{actor} ha compartido una nueva idea en {title}: {idea}",
        linkLabel: "Leer la idea",
      },
      proposalSubmitted: {
        subject: "Nueva propuesta de cambio para tu borrador de ley de {title}",
        lead: "{actor} ha propuesto un cambio en tu borrador de ley de {title}:",
        linkLabel: "Revisar la propuesta",
        why: "creaste este borrador de ley",
      },
      proposalAccepted: {
        subject: "Se ha aceptado tu propuesta de cambio en {title}",
        lead: "{actor} ha aceptado el cambio que propusiste para el borrador de ley de {title}. Ahora empieza así:",
      },
      proposalRejected: {
        subject: "Se ha rechazado tu propuesta de cambio en {title}",
        lead: "{actor} ha rechazado el cambio que propusiste para el borrador de ley de {title}. Habías propuesto:",
      },
      proposalResolved: { linkLabel: "Ver el borrador de ley", why: "propusiste este cambio" },
      draftUpdated: {
        subject: "Se ha actualizado el borrador de ley de {title}",
        lead: "{actor} ha aceptado un cambio de {proposer} en el borrador de ley de {title}. Ahora empieza así:",
        linkLabel: "Leer el borrador de ley",
      },
      following: "sigues este desafío",
      footer: "Recibes este correo porque {why}.",
      unsubscribeText: "Para dejar de recibir estos correos, cancela la suscripción aquí: {url}",
      unsubscribeLink: "Cancela la suscripción",
      unsubscribeAfter: " a los correos de notificación.",
    },
  },
};
