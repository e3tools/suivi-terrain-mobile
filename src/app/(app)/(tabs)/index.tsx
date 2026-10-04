import { FacilitatorHome } from '@/components/home/facilitator-home';
import { SpecialistHome } from '@/components/home/specialist-home';
import { useAuth } from '@/providers/auth-provider';

export default function HomeScreen() {
  const { user } = useAuth();
  if (!user) return null;
  if (user.role === 'regional_specialist' || user.role === 'national_specialist') {
    return <SpecialistHome user={user} />;
  }
  return <FacilitatorHome user={user} />;
}
