/** Stable IDs and ISO dates are compatible with PostgreSQL UUID/date columns. */
export type EntityId = string;
export type ISODate = string; // YYYY-MM-DD (local calendar date)
export type ISODateTime = string;
export type Rating = 1 | 2 | 3 | 4 | 5;

export interface BaseEntity {
  id: EntityId;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

/** One dated note, regardless of whether it was typed or dictated. */
export interface PersonNote {
  id: EntityId;
  date: ISODate;
  text: string;
  original?: string;
}

export type BirthdayCalendar = "solar" | "lunar";
export interface Birthday {
  calendar: BirthdayCalendar;
  year: number | null;
  month: number;
  day: number;
  /** Only applicable to lunar birthdays. No calendar conversion is implied. */
  leapMonth: boolean;
}

export interface Person extends BaseEntity {
  name: string;
  tags: string[];
  /** Other contact information, including legacy SNS or unstructured values. */
  contact: string;
  phoneNumbers: string[];
  phoneLabels?: Record<string,string>;
  emails: string[];
  company: string;
  jobTitle: string;
  /** A contact can belong to more than one address-book account. */
  sourceTags: string[];
  birthday: Birthday | null;
  lastMet: ISODate | null;
  notes: PersonNote[];
}

/** A reusable tag catalogue, including tags not yet assigned to anyone. */
export type PersonTagKind = "tags" | "sourceTags";
/** Stable parent IDs let groups be renamed without changing person records. */
export interface RelationGroup { id: string; name: string; tags: string[] }
export type PersonTagCatalog = Record<PersonTagKind, string[]> & { relationGroups?: RelationGroup[] };

/** Only two location fields are stored; future levels can extend this interface. */
export interface RestaurantLocation {
  area: string;
  subLocation: string;
}

export type CuisineCategory = string;
export type RoomAvailability = "yes" | "no" | "unknown";
export type VisitStatus = "visited" | "planned" | "unknown";

/** Keep imported details independently of the two-level location. */
export interface RestaurantDetails {
  address: string;
  phone: string;
  priceInfo: string;
  recommendedBy: string;
  featureNotes: string;
  tags: string[];
  mapLink: string;
  informationDate: string;
  businessCheckedOn?: string;
  businessVerification: string;
  sourceLabel: string;
  sourceRowId: string;
}

export interface Restaurant extends BaseEntity, RestaurantLocation {
  name: string;
  cuisineCategory: CuisineCategory;
  cuisines: string[];
  roomAvailability: RoomAvailability;
  rating: Rating | null;
  status: VisitStatus;
  review: string;
  recommendedMenu: string;
  details: RestaurantDetails;
}
/** Reserved for phase 2: a dining visit can link multiple people to one restaurant. */
export interface DiningVisit extends BaseEntity {
  restaurantId: EntityId;
  personIds: EntityId[];
  visitedOn: ISODate;
  notes: string;
}
export type NewEntity<T extends BaseEntity> = Omit<T, keyof BaseEntity>;
export type PersonInput = NewEntity<Person>;
export type RestaurantInput = NewEntity<Restaurant>;
