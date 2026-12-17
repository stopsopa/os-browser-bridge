/**
 * Output format of the scrapers in this directory. This is the single place where it is defined:
 * every site specific script has to return JobOffer[].
 */

/** [min, max] for a range, [fixed] for a single amount */
export type Salary = [number, number] | [number];

export interface JobOffer {
  /** title of the offer */
  job: string;
  /** absolute url of the offer */
  link: string;
  company_name: string;
  /** absolute url, missing when the page has no link to the company */
  company_link?: string;
  /** location restriction, job type, category ... */
  tags: string[];
  /** true when the logged in user already applied */
  applied: boolean;
  salary?: Salary;
  /** salary exactly as on the page: salary alone doesn't tell currency nor if it is per year or per hour */
  salary_text?: string;
  /** true for contractor offers */
  contract: boolean;
}
