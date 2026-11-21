import type { Metadata } from "next";
import { HOME_LANGUAGES, homeLanguage, SITE_URL } from "../../modules/studio-home/seo";
import styles from "./page.module.css";

type Language = (typeof HOME_LANGUAGES)[number];
const path = "/online-terminbuchung-kosmetikstudio";
const url = (language: Language) => `${SITE_URL}${path}?lang=${language}`;
const copy = {
  de: {
    title: "Online-Terminbuchung für Kosmetikstudios | Fixmit",
    description:
      "Zeige Behandlungen, lege buchbare Zeiten fest und teile deine eigene Buchungsseite. So funktioniert die Terminbuchung mit Fixmit für Kosmetikstudios.",
    heading: "Online-Terminbuchung für dein Kosmetikstudio",
    intro:
      "Deine Kundinnen und Kunden sehen deine Leistungen und freie Termine auf einer eigenen Buchungsseite. Du pflegst Angebot und Zeiten im Studio; Fixmit übernimmt den Buchungsablauf.",
    steps: [
      "Leistungen anlegen",
      "Buchbare Zeiten festlegen",
      "Buchungslink teilen",
      "Bestätigte Termine verwalten",
    ],
    details: [
      "Lege für jede Behandlung Titel, Beschreibung und Dauer fest. Wo ein Preis angezeigt werden soll, kannst du ihn hinterlegen.",
      "Bestimme deine wöchentlichen Arbeitszeiten und sperre einzelne Zeiträume, wenn du nicht verfügbar bist.",
      "Teile den Link zu deiner öffentlichen Seite auf deiner Website oder in deinem Profil. Kunden wählen dort eine Leistung und einen angebotenen Termin.",
      "Nach der Buchung siehst du den Termin im Studio-Kalender. Du kannst ihn dort verwalten; Benachrichtigungen hängen von den aktivierten Einstellungen ab.",
    ],
    image: "Echte Fixmit-Studio-Ansicht mit einer beispielhaften Gesichtsbehandlung",
    note: "Beispieldaten in der Abbildung. Die Verfügbarkeit richtet sich nach deinen Einstellungen.",
    cta: "Studio registrieren",
    back: "Alle Fixmit-Funktionen ansehen",
    app: "Fixmit Studio im App Store",
    section: "So läuft eine Buchung ab",
  },
  en: {
    title: "Online booking for beauty studios | Fixmit",
    description:
      "Show treatments, set bookable hours and share your own booking page. See how Fixmit works for beauty studios.",
    heading: "Online booking for your beauty studio",
    intro:
      "Clients see your services and available appointments on your own booking page. You manage your offer and hours in the studio; Fixmit handles the booking flow.",
    steps: [
      "Add services",
      "Set available hours",
      "Share your booking link",
      "Manage confirmed appointments",
    ],
    details: [
      "Set a title, description and duration for each treatment. You can add a displayed price where needed.",
      "Choose weekly working hours and block individual periods when you are unavailable.",
      "Share your public page on your website or profile. Clients select a service and an offered time there.",
      "After a booking, the appointment appears in your studio calendar. You can manage it there; notifications depend on your enabled settings.",
    ],
    image: "Real Fixmit Studio screen with an example facial treatment",
    note: "The image contains example data. Availability depends on your settings.",
    cta: "Register your studio",
    back: "See all Fixmit features",
    app: "Fixmit Studio on the App Store",
    section: "How booking works",
  },
  es: {
    title: "Reservas online para centros de estética | Fixmit",
    description:
      "Muestra tratamientos, define horarios disponibles y comparte tu propia página de reservas con Fixmit.",
    heading: "Reservas online para tu centro de estética",
    intro:
      "Tus clientes ven tus servicios y citas libres en tu propia página. Tú gestionas la oferta y los horarios desde el estudio; Fixmit organiza la reserva.",
    steps: ["Añadir servicios", "Definir horarios", "Compartir el enlace", "Gestionar las citas"],
    details: [
      "Indica el nombre, la descripción y la duración de cada tratamiento. Puedes mostrar un precio cuando corresponda.",
      "Elige el horario semanal y bloquea periodos concretos cuando no estés disponible.",
      "Comparte el enlace de tu página pública en tu web o perfil. Los clientes eligen un servicio y una hora disponible.",
      "Después de la reserva, la cita aparece en el calendario del estudio. Las notificaciones dependen de la configuración activada.",
    ],
    image: "Pantalla real de Fixmit Studio con un tratamiento facial de ejemplo",
    note: "La imagen contiene datos de ejemplo. La disponibilidad depende de tu configuración.",
    cta: "Registrar mi estudio",
    back: "Ver todas las funciones",
    app: "Fixmit Studio en App Store",
    section: "Así funciona una reserva",
  },
  fr: {
    title: "Réservation en ligne pour instituts de beauté | Fixmit",
    description:
      "Présentez vos soins, définissez vos disponibilités et partagez votre propre page de réservation avec Fixmit.",
    heading: "Réservation en ligne pour votre institut de beauté",
    intro:
      "Vos clients voient vos prestations et les créneaux disponibles sur votre propre page. Vous gérez l'offre et les horaires dans le studio ; Fixmit organise la réservation.",
    steps: ["Ajouter les prestations", "Définir les horaires", "Partager le lien", "Gérer les rendez-vous"],
    details: [
      "Renseignez le titre, la description et la durée de chaque soin. Vous pouvez afficher un prix si nécessaire.",
      "Choisissez vos horaires hebdomadaires et bloquez certaines périodes d'indisponibilité.",
      "Partagez le lien de votre page publique sur votre site ou profil. Les clients choisissent une prestation et un horaire proposé.",
      "Après la réservation, le rendez-vous apparaît dans le calendrier du studio. Les notifications dépendent des réglages activés.",
    ],
    image: "Écran réel de Fixmit Studio avec un soin du visage d'exemple",
    note: "L'image contient des données d'exemple. Les disponibilités dépendent de vos réglages.",
    cta: "Inscrire mon studio",
    back: "Voir toutes les fonctions",
    app: "Fixmit Studio sur l'App Store",
    section: "Comment se déroule une réservation",
  },
  it: {
    title: "Prenotazioni online per centri estetici | Fixmit",
    description:
      "Mostra i trattamenti, imposta gli orari disponibili e condividi la tua pagina di prenotazione con Fixmit.",
    heading: "Prenotazioni online per il tuo centro estetico",
    intro:
      "I clienti vedono i servizi e gli appuntamenti disponibili sulla tua pagina. Gestisci l'offerta e gli orari nello studio; Fixmit organizza la prenotazione.",
    steps: ["Aggiungi i servizi", "Imposta gli orari", "Condividi il link", "Gestisci gli appuntamenti"],
    details: [
      "Inserisci titolo, descrizione e durata di ogni trattamento. Puoi mostrare un prezzo dove serve.",
      "Scegli gli orari settimanali e blocca i periodi in cui non sei disponibile.",
      "Condividi il link alla pagina pubblica sul sito o nel profilo. I clienti scelgono un servizio e un orario proposto.",
      "Dopo la prenotazione, l'appuntamento appare nel calendario dello studio. Le notifiche dipendono dalle impostazioni attivate.",
    ],
    image: "Schermata reale di Fixmit Studio con un trattamento viso d'esempio",
    note: "L'immagine contiene dati di esempio. La disponibilità dipende dalle tue impostazioni.",
    cta: "Registra il tuo studio",
    back: "Scopri tutte le funzioni",
    app: "Fixmit Studio su App Store",
    section: "Come funziona la prenotazione",
  },
  ru: {
    title: "Онлайн-запись для студий красоты | Fixmit",
    description:
      "Покажите услуги, настройте свободное время и поделитесь собственной страницей записи через Fixmit.",
    heading: "Онлайн-запись для вашей студии красоты",
    intro:
      "Клиенты видят услуги и свободное время на вашей странице записи. Вы управляете услугами и расписанием в студии, а Fixmit помогает оформить запись.",
    steps: ["Добавьте услуги", "Настройте время", "Поделитесь ссылкой", "Управляйте записями"],
    details: [
      "Укажите название, описание и длительность каждой процедуры. При необходимости можно показывать цену.",
      "Задайте часы работы на неделю и закройте отдельные периоды, когда вы недоступны.",
      "Разместите ссылку на публичную страницу на сайте или в профиле. Клиенты выберут услугу и предложенное время.",
      "После бронирования запись появляется в календаре студии. Уведомления зависят от включённых настроек.",
    ],
    image: "Реальный экран Fixmit Studio с примером процедуры для лица",
    note: "На изображении примерные данные. Доступное время зависит от ваших настроек.",
    cta: "Зарегистрировать студию",
    back: "Все возможности Fixmit",
    app: "Fixmit Studio в App Store",
    section: "Как проходит запись",
  },
} as const;

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}): Promise<Metadata> {
  const language = homeLanguage((await searchParams).lang);
  const c = copy[language];
  return {
    title: c.title,
    description: c.description,
    alternates: {
      canonical: url(language),
      languages: {
        ...Object.fromEntries(HOME_LANGUAGES.map((code) => [code, url(code)])),
        "x-default": url("de"),
      },
    },
    openGraph: {
      title: c.title,
      description: c.description,
      url: url(language),
      images: [{ url: `${SITE_URL}/fixmit/seo/studio-service-example.png`, alt: c.image }],
    },
  };
}

export default async function BeautyStudioBooking({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const language = homeLanguage((await searchParams).lang);
  const c = copy[language];
  return (
    <main className={styles.page} lang={language}>
      <header className={styles.header}>
        <a href={`/?lang=${language}`} aria-label="Fixmit">
          <img src="/api/logo?brand=fixmit" alt="Fixmit" width="150" height="50" />
        </a>
        <a href={`/?lang=${language}`}>{c.back}</a>
      </header>
      <article>
        <div className={styles.hero}>
          <div>
            <p className={styles.eyebrow}>FIXMIT STUDIO</p>
            <h1>{c.heading}</h1>
            <p className={styles.intro}>{c.intro}</p>
            <div className={styles.actions}>
              <a className={styles.primary} href={`/register?lang=${language}`}>
                {c.cta}
              </a>
              <a className={styles.secondary} href="https://apps.apple.com/app/id6831690331">
                {c.app}
              </a>
            </div>
          </div>
          <figure>
            <img src="/fixmit/seo/studio-service-example.png" alt={c.image} width="1179" height="2556" />
            <figcaption>{c.note}</figcaption>
          </figure>
        </div>
        <section>
          <h2>{c.section}</h2>
          <ol>
            {c.steps.map((step, i) => (
              <li key={step}>
                <span>{String(i + 1).padStart(2, "0")}</span>
                <div>
                  <h3>{step}</h3>
                  <p>{c.details[i]}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
        <p className={styles.bottom}>
          <a className={styles.primary} href={`/register?lang=${language}`}>
            {c.cta}
          </a>
        </p>
      </article>
    </main>
  );
}
