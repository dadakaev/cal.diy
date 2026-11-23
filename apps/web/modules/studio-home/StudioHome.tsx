import process from "node:process";
import type { TFunction } from "i18next";
import { FooterProjectLinks } from "./FooterProjectLinks";
import styles from "./home.module.css";
import { LanguageMenu } from "./LanguageMenu";
import { ProPricing } from "./ProPricing";
import type { HomeLanguage } from "./seo";
import { FAQ_ITEMS } from "./seo";

export default function StudioHome({
  t,
  language,
  signedIn = false,
  registrationEnabled = false,
}: {
  t: TFunction;
  language: HomeLanguage;
  signedIn?: boolean;
  registrationEnabled?: boolean;
}) {
  return (
    <div className={styles.home} lang={language} id="top">
      <a className={styles.skip} href="#content">
        {t("home_skip")}
      </a>
      <header className={styles.header}>
        <a href="#top" className={styles.brand} aria-label="Fixmit">
          <img
            src="/api/logo?brand=fixmit"
            alt="Fixmit"
            width={180}
            height={60}
            style={{ objectFit: "contain" }}
          />
        </a>
        <nav className={styles.nav} aria-label={t("home_nav_features")}>
          <a href="#features">{t("home_nav_features")}</a>
          <a href="#how">{t("home_nav_how")}</a>
          <a href={`/pricing?lang=${language}`}>{t("public_pricing_title")}</a>
          <a href={`/online-terminbuchung-kosmetikstudio?lang=${language}`}>{t("home_beauty_use_case")}</a>
        </nav>
        <div className={styles.headerActions}>
          <LanguageMenu language={language} label={t("home_language")} />
          <a href={signedIn ? "/studio" : `/auth/login?lang=${language}`}>
            {t(signedIn ? "studio_open_dashboard" : "home_login")}
          </a>
          <a className={styles.buttonSmall} href={`/register?lang=${language}`}>
            {t("home_register")}
          </a>
        </div>
      </header>
      <main id="content">
        <section className={styles.hero}>
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}>
              <span className={styles.dot} />
              {t("home_eyebrow")}
            </p>
            <h1>
              {t("home_title")}
              <br />
              <em>{t("home_title_accent")}</em>
              <br />
              {t("home_title_end")}
            </h1>
            <p className={styles.lead}>{t("home_description")}</p>
            <div className={styles.actions}>
              <a className={`${styles.button} ${styles.heroRegister}`} href={`/register?lang=${language}`}>
                {t("home_register")}
              </a>
              <a
                className={styles.heroAppDownload}
                href="https://apps.apple.com/app/id6831690331"
                aria-label={t("home_app_store_download")}>
                <img
                  src={`/app-store-badges/${language}.svg`}
                  alt={t("home_app_store_download")}
                  height={48}
                />
              </a>
            </div>
            {!registrationEnabled && <p className={styles.note}>{t("home_early")}</p>}
          </div>
          <figure className={styles.preview} id="preview" aria-label={t("ux_app_example")}>
            <img
              src="/fixmit/seo/studio-service-example.png"
              alt={t("ux_app_example")}
              width={1179}
              height={2556}
              style={{
                display: "block",
                width: "min(100%, 300px)",
                height: "auto",
                maxHeight: 620,
                objectFit: "contain",
                margin: "0 auto",
              }}
            />
            <figcaption>{t("ux_app_example")}</figcaption>
          </figure>
        </section>
        <section className={styles.industries} aria-label={t("home_nav_studios")}>
          <p className={styles.eyebrow}>{t("home_industries")}</p>
          <div>
            {["beauty", "barber", "hair", "coaching"].map((key) => (
              <span key={key}>{t(`home_${key}`)}</span>
            ))}
          </div>
        </section>
        <section className={styles.section} id="features">
          <div className={styles.sectionHeading}>
            <p className={styles.eyebrow}>{t("home_nav_features")}</p>
            <h2>{t("home_features_title")}</h2>
            <p>{t("home_features_text")}</p>
          </div>
          <div className={styles.features}>
            {[1, 2, 3].map((n) => (
              <article key={n}>
                <span className={styles.featureNumber}>0{n}</span>
                <h3>{t(`home_feature_${n}`)}</h3>
                <p>{t(`home_feature_${n}_text`)}</p>
              </article>
            ))}
          </div>
        </section>
        <section className={styles.how} id="how">
          <div>
            <p className={styles.eyebrow}>{t("home_nav_how")}</p>
            <h2>{t("home_how_title")}</h2>
            <p className={styles.howAside}>{t("home_focus")}</p>
          </div>
          <ol>
            {[1, 2, 3].map((n) => (
              <li key={n}>
                <span>{n}</span>
                <div>
                  <h3>{t(`home_step_${n}`)}</h3>
                  <p>{t(`home_step_${n}_text`)}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
        <section className={styles.roadmap}>
          <div>
            <p className={styles.eyebrow}>{t("home_roadmap")}</p>
            <h2>{t("home_roadmap_title")}</h2>
            <p>{t("home_roadmap_text")}</p>
          </div>
          <ul>
            {[1, 2, 3].map((n) => (
              <li key={n}>{t(`home_roadmap_${n}`)}</li>
            ))}
          </ul>
        </section>
        <ProPricing t={t} language={language} upcoming={process.env.FIXMIT_BILLING_ENABLED !== "true"} link />
        <section className={styles.beautyLink}>
          <h2>{t("home_beauty_heading")}</h2>
          <p>{t("home_beauty_description")}</p>
          <a href={`/online-terminbuchung-kosmetikstudio?lang=${language}`}>{t("home_beauty_use_case")}</a>
        </section>
        <section className={styles.faq} id="faq">
          <h2>{t("home_faq_title")}</h2>
          <div>
            {FAQ_ITEMS.map((n) => (
              <details key={n}>
                <summary>{t(`home_faq_${n}`)}</summary>
                <p>{t(`home_faq_${n}_text`)}</p>
              </details>
            ))}
          </div>
        </section>
        <section className={styles.join} id="registration">
          <p className={styles.eyebrow}>{t("home_register")}</p>
          <h2>{t("home_join_title")}</h2>
          <p>{t("home_join_text")}</p>
          <a className={styles.button} href={`/register?lang=${language}`}>
            {t("home_register")}
          </a>
        </section>
      </main>
      <footer className={styles.footer}>
        <div>
          <strong>Fixmit</strong>
          <p>{t("home_footer")}</p>
        </div>
        <nav style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
          {["pricing", "terms", "privacy", "refund", "imprint"].map((slug) => (
            <a key={slug} href={`/${slug}?lang=${language}`}>
              {t(`public_${slug}_title`)}
            </a>
          ))}
        </nav>
        <a
          className={styles.footerAppDownload}
          href="https://apps.apple.com/app/id6831690331"
          aria-label={t("home_app_store_download")}>
          <img src={`/app-store-badges/${language}.svg`} alt={t("home_app_store_download")} height={40} />
        </a>
        <FooterProjectLinks replivyLabel={t("footer_replivy_link")} />
      </footer>
    </div>
  );
}
