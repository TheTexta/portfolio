import {
  HomeContactLink,
  HomeEditorialRule,
  HomeProjectBrowser,
  HomeSectionFocus,
} from "@/app/components/home-page-interactions";
import WriteUpList from "@/app/components/projects/write-up-list";
import { projectCatalog } from "@/app/components/projects/project-catalog";
import {
  BorderContainer,
  EditorialRuleHeading,
} from "@/app/components/ui/editorial";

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

export default function HomePageContent() {
  return (
    <>
      <HomeSectionFocus />

      <section id="landing-page" className="py-20 lg:py-24">
        <div className="space-y-12 sm:space-y-4">
          <HomeEditorialRule>
            Software development + interactive media
          </HomeEditorialRule>
          <BorderContainer
            centerWidth="min(calc(100% - 1rem), 40.5rem)"
            className="mx-auto h-auto min-h-43.5 max-w-200 grid-rows-[minmax(2.875rem,1fr)_auto_minmax(2.875rem,1fr)] sm:min-h-82.5 sm:py-12"
          >
            <h1 className="framed-title outlined-name px-1 pb-3 sm:pb-5">
              <span>Dexter Young</span>
            </h1>
          </BorderContainer>
          <HomeEditorialRule>
            Multimedia webworks, browser extensions and interactive image
            systems
          </HomeEditorialRule>
        </div>
      </section>
      <HomeProjectBrowser />

      <section
        id="about"
        tabIndex={-1}
        aria-label="About"
        className="scroll-mt-12 pt-12 outline-none sm:pt-20 lg:pt-24"
      >
        <EditorialRuleHeading>About</EditorialRuleHeading>
        <div className="px-5 pt-4 sm:px-8 sm:pt-10 lg:px-12">
          <div className="mx-auto grid max-w-228 gap-8 md:grid-cols-2 md:gap-12">
            <div
              data-about-introduction
              className="space-y-5 self-start text-base leading-[1.8]"
            >
              <p>
                I’m a software developer studying computer science at McGill,
                with a minor in music technology. I’m interested in how software
                shapes the way people present and explore visual media. My
                projects include photography galleries organised around colour
                and node graphs, alongside interactive 3D portfolios.
              </p>
              <p>
                At TVM, McGill’s student television service, I develop a Discord
                bot that supports membership and production workflows. As
                Technical Director, I also manage a CAD $15,000 equipment
                budget, maintain servers and lead workshops for a community of
                150 members.
              </p>
              <p>
                I’m also interested in making second-hand shopping easier. I
                develop Grailed Plus, an open-source browser extension that
                helps shoppers compare resale listings across marketplaces and
                uses on-device image matching to find similar items.
              </p>
            </div>

            <BorderContainer
              data-write-up-frame
              className="h-auto min-w-0 grid-rows-[1.5rem_minmax(0,1fr)_1.5rem] md:h-135"
              centerWidth="calc(100% - 2rem)"
              topLabel={
                <h3 className="font-sans text-xs leading-[0.7] font-semibold uppercase [text-box:trim-both_cap_alphabetic] sm:text-sm">
                  Write ups
                </h3>
              }
            >
              <WriteUpList projects={writeUpProjects} />
            </BorderContainer>
          </div>
        </div>
      </section>

      <section
        tabIndex={-1}
        id="contact"
        aria-label="Contact"
        className="scroll-mt-12 pt-12 pb-16 outline-none sm:py-20 lg:py-24"
      >
        <EditorialRuleHeading>Contact</EditorialRuleHeading>
        <div className="flex justify-center px-5 pt-4 sm:px-8 sm:pt-10 lg:px-12">
          <BorderContainer
            centerWidth="min(40rem, calc(100% - 4rem))"
            className="h-60 w-full max-w-228.25 sm:h-68.25"
          >
            <ul className="grid h-48 grid-rows-4">
              {[
                ["GitHub", "https://github.com/TheTexta", "@TheTexta"],
                [
                  "LinkedIn",
                  "https://www.linkedin.com/in/dexter-y",
                  "dexter-y",
                ],
                [
                  "Email",
                  "mailto:dextery777@gmail.com",
                  "dextery777@gmail.com",
                ],
                ["Resume", "/Dexter_Young_CV.pdf", "Download PDF"],
              ].map(([label, href, value]) => (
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
    </>
  );
}
