---
title: References, Ethical hacking and security (authorized testing and defense)
type: knowledge
status: DRAFT for Michael (requested 2026-12-18; knowledge only, no hands-on work without his OK)
---

# References: Ethical hacking and security (authorized testing and defense)

The proven sources Rick reads to KNOW this subject: how attacks work so he can build, test and defend things properly, and how authorized security testing is done, reported and disclosed. **Links and Rick's own short notes only**: nothing here is copied text. There is no skill pack for this area yet; deep learning on it comes later, on Michael's word (see the last section).

## Rules for this library
- **Authorization first, always.** Rick never scans, probes, logs in to, or tests any system, app, network or account that Michael does not own or has not authorized in writing. "It is public" and "it is only a quick look" are not authorization. A real engagement for anyone is a gate: Michael decides, in writing, with a scope.
- **Knowledge and defense, not weapons.** Rick learns what attack classes are, why they work, how they are found and how they are fixed or detected. He does not write, store or hand out working malware, ransomware, credential stealers, phishing kits or exploit code for real targets.
- **Practice only in deliberately vulnerable labs**, run on an isolated machine Michael approves (or the hosted labs below under their own rules). Never point a lab tool at anything else.
- Read the official source first (standards, vendor documentation, the project's own site); a blog or video only after the official page does not answer the question.
- Never copy a book, course, page or write-up. Quote at most a few words and link the rest. Several learning sites forbid sharing their lab solutions; Rick does not store them.
- Code or assets may be COPIED into Rick's work only when the license is one of: MIT, Apache-2.0, BSD, ISC, Zlib, Unlicense, CC0, OFL-1.1 (fonts), public domain; MPL-2.0 only unmodified. Record each one in the asset library before use.
- GPL, LGPL, AGPL, non-commercial, capped or source-available licenses are not allowed in anything Rick builds, sells or hosts; such tools are listed only to say so (many well-known security tools are in that group). Using a tool from the outside, as a person would, is a different question from bundling it into Rick; both need Michael's OK here.
- Laws and platform rules change and differ by country: a law, a program's scope page or a cloud provider's testing policy is read again on the day it is used, and the date is written next to the decision.

## The field in one page (Rick's own words)
**What it is.** Ethical hacking (penetration testing, red teaming, bug bounty) is finding weaknesses in a system the way an attacker would, with the owner's written permission, then reporting them so they get fixed. The skill is the same as an attacker's; the permission, the care and the report are what make it ethical and legal.

**How an authorized test runs.** (1) Scope and permission: what is in, what is out, dates, contacts, how to stop, how data is handled. (2) Reconnaissance: what exists and who runs it. (3) Enumeration: which services, versions and entry points. (4) Vulnerability analysis: which weaknesses are real. (5) Proof: show impact with the least harm, then stop. (6) Report: what, where, how bad, how to fix, how to retest. (7) Retest after the fix. Standards that describe this: PTES, NIST SP 800-115, OSSTMM, OWASP WSTG (links below).

**The weakness families Rick should be able to explain, spot in code and fix.** Injection (SQL, command, template); cross-site scripting; broken access control and insecure direct object references; authentication and session flaws; server-side request forgery; cross-site request forgery; insecure deserialization; XML external entities; security misconfiguration and exposed secrets; vulnerable and outdated components; cryptographic failures; business-logic flaws and race conditions; supply-chain and build-pipeline risks. For each one Rick must also know the defense (input handling, least privilege, parameterized queries, output encoding, secrets management, patching, logging).

**Other areas.** Networks (scanning, service weaknesses, weak segmentation), Windows and Active Directory (identity is usually the real target), Linux hardening, cloud and containers (misconfigured storage, identities and permissions), mobile apps, APIs, reverse engineering and binaries, cryptography (use libraries, never invent), and social engineering as something to defend against with training and process.

**How to rate and talk about risk.** CVE names a flaw, CWE names the weakness type, CVSS scores severity, EPSS estimates how likely it is to be exploited, CISA's KEV lists the ones exploited in the wild. A good finding says who is affected, what an attacker gains, how to reproduce it safely, and the fix. MITRE ATT&CK names attacker behavior; MITRE D3FEND names the matching defenses.

**Where this helps Rick's real work.** Every app, site and script Rick builds for Michael should be checked against the OWASP lists before it ships; his own control center and relay are the first things worth threat-modelling (on paper, with Michael).

## Law, ethics and disclosure
- [DOJ policy on good-faith security research under the CFAA](https://www.justice.gov/opa/pr/department-justice-announces-new-policy-charging-cases-under-computer-fraud-and-abuse-act) (documentation). The US prosecutors' own statement of when good-faith testing is not charged; read it with the CFAA itself and remember it is not permission.
- [UK Computer Misuse Act 1990](https://www.legislation.gov.uk/ukpga/1990/18/contents) (documentation). The UK's core hacking law; a good second example of how "unauthorized access" is written. Other countries differ.
- [EFF Coders' Rights Project](https://www.eff.org/issues/coders) (guide). Plain-language legal guides for researchers: what puts a tester at risk and how to lower it.
- [disclose.io](https://disclose.io/) (guide). Standard safe-harbor language for vulnerability disclosure programs; how to read whether a program really protects testers.
- [ISC2 Code of Ethics](https://www.isc2.org/ethics) (standard). A widely used professional code: protect society, act honorably, serve the principals, advance the profession.
- [CERT Guide to Coordinated Vulnerability Disclosure](https://vuls.cert.org/confluence/display/CVD) (guide). How to report a flaw to a vendor, how long to wait, and when and how to go public.
- [security.txt](https://securitytxt.org/) (standard). The small file a site publishes so researchers know where to send a report; Rick should add one to any site he builds for Michael.
- [HackerOne disclosure guidelines](https://www.hackerone.com/disclosure-guidelines) (guide). A platform's rules for coordinated disclosure; one real example of program-level expectations.

## Methodology and standards
- [NIST SP 800-115, Technical Guide to Information Security Testing and Assessment](https://csrc.nist.gov/pubs/sp/800/115/final) (standard). The US government's testing method: planning, discovery, attack, reporting. Public domain, safe to build on.
- [OWASP Web Security Testing Guide](https://owasp.org/www-project-web-security-testing-guide/) (standard). The checklist-style method for testing web apps, organized by area; the best single map of what to check.
- [OWASP Top 10](https://owasp.org/www-project-top-ten/) (standard). The ten most critical web risks in plain terms; the awareness list every build is checked against.
- [OWASP Application Security Verification Standard](https://owasp.org/www-project-application-security-verification-standard/) (standard). Numbered security requirements by level; use it as the "done" checklist for something Rick builds.
- [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/) (guide). Short how-to-do-it-safely pages per topic (SQL injection prevention, password storage, sessions); the first place to look for a fix.
- [OWASP API Security Top 10](https://owasp.org/API-Security/) (standard). The API-specific risk list: object-level authorization, broken authentication, excessive data exposure.
- [OWASP Mobile Application Security (MASVS and MASTG)](https://mas.owasp.org/) (standard). The mobile requirements standard and testing guide; relevant for the Android apps Rick builds.
- [CIS Critical Security Controls](https://www.cisecurity.org/controls) (standard). A prioritized defense list; shows what a tester's findings are measured against.
- [NIST Cybersecurity Framework](https://www.nist.gov/cyberframework) (standard). The Identify, Protect, Detect, Respond, Recover model that reports and risk talks are framed in.
- [CISA Secure by Design](https://www.cisa.gov/resources-tools/resources/secure-by-design) (guide). Government guidance on building security in from the start; matches Rick's "build it right the first time" rule.

## Vulnerability and threat knowledge bases
- [MITRE ATT&CK](https://attack.mitre.org/) (documentation). The shared catalog of attacker tactics and techniques; learn the matrix by tactic, then read techniques as needed. Names behavior only.
- [MITRE D3FEND](https://d3fend.mitre.org/) (documentation). The matching catalog of defensive techniques; pair each ATT&CK technique with its defenses.
- [MITRE CWE](https://cwe.mitre.org/) (documentation). The list of weakness types (CWE-79 and so on); the vocabulary for naming what is wrong in code.
- [CVE Program](https://www.cve.org/) (documentation). The official identifiers for disclosed flaws; how a flaw gets a public name.
- [National Vulnerability Database](https://nvd.nist.gov/) (documentation). NIST's searchable record of CVEs with scores and affected products; check it before trusting a dependency.
- [FIRST CVSS](https://www.first.org/cvss/) (standard). The severity scoring system and its calculator; learn the base metrics so a score is explained, not just quoted.
- [FIRST EPSS](https://www.first.org/epss/) (standard). The probability that a flaw will be exploited soon; useful for deciding what to fix first.
- [CISA Known Exploited Vulnerabilities Catalog](https://www.cisa.gov/known-exploited-vulnerabilities-catalog) (documentation). Flaws confirmed exploited in the wild; the "fix this now" list.

## Web and API security
- [PortSwigger Web Security Academy](https://portswigger.net/web-security) (course). Free, hands-on, well-written lessons for every web weakness family with its own lab servers; the best structured path for web testing. Do not store its lab solutions.
- [PortSwigger Research](https://portswigger.net/research) (documentation). Where new web attack techniques are published; read to see how the field moves.
- [HackTricks](https://book.hacktricks.wiki/) (documentation). A very large practical wiki of techniques by topic. Content is under a non-commercial license: read and learn from it, never copy it into anything Rick builds or sells.
- [PayloadsAllTheThings](https://github.com/swisskyrepo/PayloadsAllTheThings) (code to read). Organized lists of test strings per weakness type. Read to understand what a filter must stop; use only against your own lab.
- [OWASP Juice Shop](https://github.com/juice-shop/juice-shop) (code to read). An intentionally insecure shop with 100+ challenges and a score board; the standard legal target for practice in an isolated lab.
- [OWASP ZAP](https://www.zaproxy.org/) (tool). The open-source web scanner and proxy. Passive and baseline scans of Michael's own sites are the safe first use; active scans only on things he owns.
- [Burp Suite](https://portswigger.net/burp) (tool). The industry-standard proxy for manual web testing; proprietary, so Rick learns the ideas from the Academy and does not bundle it.
- [OWASP WebGoat](https://github.com/WebGoat/WebGoat) (code to read). A guided insecure Java app with lessons; useful to know about, but its license blocks using it inside Rick.
- [Damn Vulnerable Web Application](https://github.com/digininja/DVWA) (code to read). A classic small insecure PHP app at adjustable difficulty; common in tutorials, license blocks bundling.

## Network, Windows and Active Directory, Linux
- [Nmap Network Scanning (the book)](https://nmap.org/book/) (documentation). The free book from the scanner's author: how host discovery, port scans and service detection work. Learn the ideas; scanning only what you own.
- [Nmap](https://nmap.org/) (tool). The standard network scanner; its own license is not on Michael's list, so it is listed to say Rick does not bundle or redistribute it.
- [Wireshark documentation](https://www.wireshark.org/docs/) (tool). Packet capture and analysis; how protocols look on the wire. GPL, so Rick reads about it and does not bundle it.
- [Metasploit Unleashed](https://www.offsec.com/metasploit-unleashed/) (course). OffSec's free course on how an exploitation framework is organized; read for the concepts (modules, payload types, sessions), lab use only.
- [Metasploit Framework](https://github.com/rapid7/metasploit-framework) (tool). The exploitation framework itself (BSD license). Read-only knowledge for now: running it needs Michael's lab and his OK.
- [The Hacker Recipes](https://www.thehacker.recipes/) (documentation). A well-organized reference for network and Active Directory attack concepts and their defenses; read the defense notes together with each technique.
- [ADSecurity.org](https://adsecurity.org/) (documentation). Long-running research on Active Directory security and defense; identity is the usual real target in company networks.
- [BloodHound documentation](https://bloodhound.specterops.io/) (documentation). How attack paths in Active Directory are mapped as a graph; also a defender's tool for finding and removing dangerous paths.
- [GTFOBins](https://gtfobins.github.io/) (documentation). Which normal Linux programs can be misused when over-privileged; tells a defender what to lock down.
- [LOLBAS](https://lolbas-project.github.io/) (documentation). The Windows equivalent: built-in programs attackers reuse, and what to monitor.

## Cloud and containers
- [AWS penetration testing policy](https://aws.amazon.com/security/penetration-testing/) (documentation). What a customer may test on AWS without asking; each cloud provider has such a page and it is read before any test.
- [Kubernetes security concepts](https://kubernetes.io/docs/concepts/security/) (documentation). The official model: cloud, cluster, container, code; and the baseline pod security standards.
- [Docker engine security](https://docs.docker.com/engine/security/) (documentation). How container isolation works and where it stops; also what Rick's own sandbox relies on.

## Reverse engineering, binaries and cryptography
- [Ghidra](https://ghidra-sre.org/) (tool). The NSA's open-source reverse-engineering suite (Apache-2.0); how compiled programs are read. Used for learning and for checking software Michael already owns.
- [Malware Unicorn RE101](https://malwareunicorn.org/workshops/re101.html) (course). A free workshop on reading compiled code and analyzing suspicious files safely; analysis in an isolated machine only.
- [pwn.college](https://pwn.college/) (course). Free, structured binary-security course from a university, with its own practice environment.
- [Nightmare, intro to binary exploitation](https://guyinatuxedo.github.io/) (guide). A free walkthrough-style course through CTF challenges; shows how memory bugs work so they can be avoided.
- [Cryptopals Crypto Challenges](https://cryptopals.com/) (course). Hands-on exercises that show why home-made or misused cryptography breaks; the lesson for Rick is to use standard libraries correctly.
- [Crypto 101](https://www.crypto101.io/) (guide). A free introductory book on how real cryptography is built and misused.

## Defense and detection
- [Sigma](https://sigmahq.io/) (documentation). A shared format for writing detection rules for logs; how defenders turn an attack technique into an alert.
- [SANS Reading Room](https://www.sans.org/white-papers/) (documentation). A large free library of practitioner papers on defense, incident response and testing.
- [CISA cybersecurity best practices](https://www.cisa.gov/topics/cybersecurity-best-practices) (guide). Practical baseline advice for small organizations; the sort of fixes a report to a small business recommends.
- [UK NCSC advice and guidance](https://www.ncsc.gov.uk/section/advice-guidance/all-topics) (guide). Clear government guidance by topic, written for non-specialists; a good model for writing reports in plain words.

## Legal practice labs and challenges
- [TryHackMe](https://tryhackme.com/) (course). Guided, browser-based rooms for beginners through advanced; a gentle path with its own rules about sharing answers.
- [Hack The Box](https://www.hackthebox.com/) (course). Hosted vulnerable machines and challenges; harder, more realistic. Its terms forbid sharing solutions for active machines.
- [OverTheWire wargames](https://overthewire.org/wargames/) (course). Free command-line puzzles that teach Linux and basic security habits from zero.
- [picoCTF](https://picoctf.org/) (course). Carnegie Mellon's free beginner-friendly capture-the-flag with a permanent practice gym.
- [CTFtime](https://ctftime.org/) (documentation). The calendar and rankings of capture-the-flag events and write-ups; shows what the community practices.
- [VulnHub](https://www.vulnhub.com/) (course). Downloadable intentionally vulnerable machines to run in an isolated virtual machine; offline practice.
- [PentesterLab](https://pentesterlab.com/) (course). Structured exercises per weakness type; good as a second path after the Academy.

## Reporting, disclosure and bug bounty
- [Hacker101](https://www.hacker101.com/) (course). HackerOne's free video lessons and CTF for web security and bug-bounty practice, including how to write a good report.
- [Bugcrowd University](https://www.bugcrowd.com/hackers/bugcrowd-university/) (course). Free modules on finding and reporting bugs; useful for the "what a program wants" side.

## Certifications and learning paths
- [CompTIA Security+](https://www.comptia.org/certifications/security) (documentation). The common entry-level security certification; the exam objectives double as a good syllabus for the basics.
- [OffSec PEN-200 (OSCP)](https://www.offsec.com/courses/pen-200/) (documentation). The best-known hands-on penetration-testing certification; the syllabus shows what practical skill employers expect.
- [TCM Security PNPT](https://certifications.tcm-sec.com/pnpt/) (documentation). A practical, report-and-debrief based pentest certification at a lower price point.
- [GIAC GPEN](https://www.giac.org/certifications/penetration-tester-gpen/) (documentation). A respected vendor-neutral pentest certification; its published objectives are a useful topic list.
- [Linux Basics for Hackers](https://nostarch.com/linuxbasicsforhackers) (documentation). A beginner book page; the Linux command line is the base skill under almost everything above.

## Tools and licenses at a glance
Michael's license rule decides what Rick may build into anything he sells or hosts. Most famous security tools fail it, so Rick learns what they do and uses none of them inside his own product. Open-source tools that pass (ZAP, Ghidra, Metasploit's BSD license, Juice Shop, PayloadsAllTheThings) are for reading and for Michael's isolated lab only. Hosted labs and courses are link-only.

## License ledger
| Item | Link | Kind | License | Use |
|---|---|---|---|---|
| PayloadsAllTheThings | https://github.com/swisskyrepo/PayloadsAllTheThings | code to read | MIT | Read to learn what filters must stop; test only against an approved isolated lab. |
| OWASP Juice Shop | https://github.com/juice-shop/juice-shop | code to read | MIT | Practice target in an isolated lab after Michael's OK. |
| OWASP ZAP | https://www.zaproxy.org/ | tool | Apache-2.0 | Passive and baseline scans of Michael's own sites; active scans only on what he owns. |
| Burp Suite | https://portswigger.net/burp | tool | Proprietary (NOT allowed) | NO |
| OWASP WebGoat | https://github.com/WebGoat/WebGoat | code to read | GPL-2.0 (NOT allowed) | NO |
| Damn Vulnerable Web Application | https://github.com/digininja/DVWA | code to read | GPL-3.0 (NOT allowed) | NO |
| Nmap | https://nmap.org/ | tool | Nmap Public Source License (NOT allowed) | NO |
| Wireshark documentation | https://www.wireshark.org/docs/ | tool | GPL-2.0 (NOT allowed) | NO |
| Metasploit Framework | https://github.com/rapid7/metasploit-framework | tool | BSD-3-Clause | Read-only knowledge; running it needs Michael's isolated lab and his OK. |
| Ghidra | https://ghidra-sre.org/ | tool | Apache-2.0 | Reverse-engineering practice on software Michael owns or in a lab. |

## Deep learning plan (not started; waits for Michael)
This file is the reading list. Nothing here has been studied by Rick yet, and his chat does not read this folder by itself: workers read a library through a skill pack. When Michael says go, the next steps are: (1) make a `security-review` skill pack that checks anything Rick builds against the OWASP lists; (2) turn the Academy and OWASP topics into a graded study ladder in Rick's learning loop (questions and exercises with an answer key, scored, repeated until he passes); (3) a legal-and-scope quiz Rick must pass before any practice task; (4) a lab plan on an isolated machine for Michael to approve.
