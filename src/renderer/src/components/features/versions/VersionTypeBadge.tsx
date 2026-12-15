import { Badge } from '../../ui/Badge'
import { versionTypeKey } from '../../../lib/format'
import { useI18n } from '../../../i18n/I18nProvider'

export function VersionTypeBadge({ type }: { type: string }): React.JSX.Element {
  const { t } = useI18n()

  const variant =
    type === 'release' ? 'pink' : type === 'snapshot' ? 'wood' : type === 'old_beta' || type === 'old_alpha' ? 'neutral' : 'outline'

  return <Badge variant={variant}>{t(versionTypeKey(type))}</Badge>
}
