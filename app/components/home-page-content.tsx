import {
  HomeContactLink,
  HomeEditorialRule,
  HomeProjectBrowser,
  HomeSectionFocus,
} from "@/app/components/home-page-interactions";

import HomeName from "@/app/components/home-name";
import WriteUpList from "@/app/components/projects/write-up-list";
import { projectCatalog } from "@/app/components/projects/project-catalog";
import {
  BorderContainer,
  EditorialRuleHeading,
} from "@/app/components/ui/editorial";

const contactLinks = [
  ["GitHub", "https://github.com/TheTexta", "@TheTexta"],
  ["LinkedIn", "https://www.linkedin.com/in/dexter-y", "dexter-y"],
  ["Email", "mailto:dextery777@gmail.com", "dextery777@gmail.com"],
  ["Resume", "/Dexter_Young_CV.pdf", "Download PDF"],
] as const;

export function MobileContactRows() {
  return (
    <ul className="divide-y divide-ink/25">
      {contactLinks.map(([label, href, value]) => (
        <li key={label}>
          <a
            href={href}
            className="flex min-h-12 items-center justify-between gap-3 px-3 text-xs leading-4 hover:bg-ink hover:text-canvas focus-visible:-outline-offset-2"
          >
            <span className="font-semibold uppercase">{label}</span>
            <span className="truncate">{value}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

function HomeLinkRow({
  label,
  href,
  value,
}: {
  label: string;
  href: string;
  value?: string;
}) {
  return (
    <li className="flex min-h-12 items-center border-b border-ink last:border-b-0">
      <HomeContactLink href={href}>
        <span className="relative z-10 shrink-0 font-semibold uppercase">
          {label}
        </span>
        {value ? (
          <span className="relative z-10 ml-auto truncate">{value}</span>
        ) : null}
      </HomeContactLink>
    </li>
  );
}

const writeUpProjects = projectCatalog.filter((project) => project.writeUpHref);

function Introduction({ className }: { className: string }) {
  return (
    <div
      data-about-introduction
      className={`space-y-5 text-base leading-[1.8] ${className}`}
    >
      <p>
        I’m a software developer studying computer science at McGill, with a
        minor in music technology. I’m interested in how software shapes the way
        people present and explore visual media. My projects include photography
        galleries organised around colour and node graphs, alongside interactive
        3D portfolios.
      </p>
      <p>
        At TVM, McGill’s student television service, I develop a Discord bot
        that supports membership and production workflows. As Technical
        Director, I also manage a CAD $15,000 equipment budget, maintain servers
        and lead workshops for a community of 150 members.
      </p>
      <p>
        I’m also interested in making second-hand shopping easier. I develop
        Grailed Plus, an open-source browser extension that helps shoppers
        compare resale listings across marketplaces and uses on-device image
        matching to find similar items.
      </p>
    </div>
  );
}

export default function HomePageContent() {
  return (
    <div>
      <HomeSectionFocus />

      <section
        id="landing-page"
        className="hidden min-h-screen items-center py-20 md:grid lg:py-24"
      >
        <div className="space-y-12 sm:space-y-4">
          <HomeEditorialRule>
            Software development + interactive media
          </HomeEditorialRule>
          <BorderContainer
            interactiveCorners
            centerWidth="min(calc(100% - 1rem), 40.5rem)"
            className="mx-auto h-auto min-h-43.5 max-w-200 grid-rows-[minmax(2.875rem,1fr)_auto_minmax(2.875rem,1fr)] sm:min-h-82.5 sm:py-12"
          >
            <HomeName />
          </BorderContainer>
          <HomeEditorialRule>
            Multimedia webworks, browser extensions and interactive image
            systems
          </HomeEditorialRule>
        </div>
      </section>
      <section aria-label="Introduction" className="md:hidden">
        <h1 className="sr-only">Dexter Young</h1>
        <Introduction className="px-5 pt-12" />
      </section>
      <HomeProjectBrowser />

      <section
        id="about"
        tabIndex={-1}
        aria-label="About"
        className="scroll-mt-8 outline-none md:scroll-mt-12 md:pt-20 lg:pt-24"
      >
        <div className="hidden md:block">
          <EditorialRuleHeading>About</EditorialRuleHeading>
        </div>
        <div className="md:px-8 md:pt-10 lg:px-12">
          <div className="mx-auto max-w-228 md:grid md:grid-cols-2 md:gap-12">
            <Introduction className="hidden self-start md:block" />

            <section
              id="write-ups"
              tabIndex={-1}
              aria-label="Write ups"
              className="min-w-0 scroll-mt-8 outline-none"
            >
              <EditorialRuleHeading className="md:hidden">
                Write ups
              </EditorialRuleHeading>
              <BorderContainer
                data-write-up-frame
                className="h-auto min-w-0 grid-rows-[1.5rem_minmax(0,1fr)_1.5rem] max-md:block max-md:px-5 max-md:pb-6 md:h-135 max-md:[&_[data-border-label]]:hidden max-md:[&>div]:after:hidden max-md:[&>span]:hidden"
                centerWidth="calc(100% - 2rem)"
                topLabel={
                  <h3 className="font-sans text-xs leading-[0.7] font-semibold uppercase [text-box:trim-both_cap_alphabetic] sm:text-sm">
                    Write ups
                  </h3>
                }
              >
                <WriteUpList projects={writeUpProjects} />
              </BorderContainer>
            </section>
          </div>
        </div>
      </section>

      <section
        tabIndex={-1}
        id="contact"
        aria-label="Contact"
        className="scroll-mt-8 outline-none md:py-20 lg:py-24"
      >
        <EditorialRuleHeading>Contact</EditorialRuleHeading>
        <div className="px-5 pb-6 md:hidden">
          <MobileContactRows />
        </div>
        <div className="hidden justify-center md:flex md:px-8 md:pt-10 lg:px-12">
          <BorderContainer
            centerWidth="min(40rem, calc(100% - 4rem))"
            className="h-60 w-full max-w-228.25 sm:h-68.25"
          >
            <ul className="grid h-48 grid-rows-4">
              {contactLinks.map(([label, href, value]) => (
                <HomeLinkRow
                  key={label}
                  label={label}
                  href={href}
                  value={value}
                />
              ))}
            </ul>
          </BorderContainer>
        </div>
      </section>
    </div>
  );
}
