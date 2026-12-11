import { CmsContent, TenantPublicProfile, WebsiteSectionConfig } from '../../../../domains/website/types';

export interface HomeTemplateProps {
  profile: TenantPublicProfile;
  basePath: string;
  isPpdbActive: boolean;
  headingFontClass: string;
  sections: Required<WebsiteSectionConfig>;
  news: CmsContent[];
  programs: CmsContent[];
  events: CmsContent[];
  announcements: CmsContent[];
  facilities: CmsContent[];
  loading: boolean;
}
