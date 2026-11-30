import { faker } from "@faker-js/faker";

/** Dummy data for request bodies and form fields; one place to change the generators. */
export const FakerData = {
  firstName: (): string => faker.person.firstName(),
  lastName: (): string => faker.person.lastName(),
  email: (first = faker.person.firstName(), last = faker.person.lastName()): string =>
    faker.internet.email({ firstName: first, lastName: last, provider: "example.com" }).toLowerCase(),
  zip: (): string => faker.location.zipCode("#####"),
  title: (): string => faker.lorem.sentence({ min: 3, max: 6 }).replace(/\.$/, ""),
  paragraph: (): string => faker.lorem.paragraph(),
  /** Four mixed characters, for values a scenario must find again (its own row, its own record). */
  uniqueSuffix: (): string => faker.string.alphanumeric({ length: 4, casing: "mixed" }),
};
