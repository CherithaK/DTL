import React, { useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { BottomNav, NavTab } from './components/BottomNav';
import { OnboardingPage } from './pages/OnboardingPage';
import { HomePage } from './pages/HomePage';
import { MealsPage } from './pages/MealsPage';
import { PantryPage } from './pages/PantryPage';
import { PeoplePage } from './pages/PeoplePage';
import { SettingsPage } from './pages/SettingsPage';
import { MealSlot } from './types';

const AppShell: React.FC = () => {
  const { user, loading, t } = useApp();
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [activeMealSlot, setActiveMealSlot] = useState<MealSlot>('breakfast');

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center text-sm text-[#6B6560]">
        {t.common.loading}
      </div>
    );
  }

  if (!user || !user.householdId) {
    return <OnboardingPage />;
  }

  const navigateToMeals = (slot: MealSlot) => {
    setActiveMealSlot(slot);
    setActiveTab('meals');
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2] md:flex">
      <BottomNav activeTab={activeTab} onSelect={setActiveTab} />

      <main className="flex-1 min-w-0 px-3.5 py-4 sm:px-6 md:px-8 md:py-7 pb-safe md:pb-8 max-w-lg md:max-w-4xl mx-auto w-full">
        {activeTab === 'home' && <HomePage onNavigateToMeals={navigateToMeals} />}
        {activeTab === 'meals' && (
          <MealsPage activeSlot={activeMealSlot} onChangeSlot={setActiveMealSlot} />
        )}
        {activeTab === 'pantry' && <PantryPage />}
        {activeTab === 'people' && <PeoplePage />}
        {activeTab === 'settings' && <SettingsPage />}
      </main>
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
