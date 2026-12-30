import { useState } from "react";
import ProgressBar from "../components/common/ProgressBar";
import Logo from "../assets/logo.webp";
import SummaryBG from "../assets/FourthStepBG.webp";
import SummaryBG480 from "../assets/FourthStepBG-480.webp";
import SummaryBG768 from "../assets/FourthStepBG-768.webp";

import SummarySection from "../components/step4/SummarySection";
import {
  runIfProfileValid,
  validateOnboardingProfile,
} from "../onboarding/profileValidation.js";

const coreFields = new Set(["fullName", "age", "weight", "height", "gender", "activity", "goal"]);

export default function Summary({ userData, onGoDashboard, onEditStep }) {
  const [errors, setErrors] = useState({});

  const handleGoDashboard = () => {
    const result = runIfProfileValid(userData, validateOnboardingProfile, onGoDashboard);
    if (!result.isValid) setErrors(result.errors);
  };

  const errorFields = Object.keys(errors);
  const needsProfileReview = errorFields.some((field) => coreFields.has(field));
  const needsLifestyleReview = errorFields.some((field) => !coreFields.has(field));

  return (
    <div className="min-h-screen bg-slate-100 flex justify-center items-center p-6">
      <div className="w-full max-w-7xl bg-white rounded-3xl shadow-2xl overflow-hidden flex flex-col lg:flex-row">

        {/* ================= LEFT PANEL ================= */}

        <div className="lg:w-2/5 relative overflow-hidden">

          {/* Background Image */}

          <img
            src={SummaryBG}
            srcSet={`${SummaryBG480} 480w, ${SummaryBG768} 768w, ${SummaryBG} 1024w`}
            sizes="(min-width: 1280px) 512px, (min-width: 1024px) 40vw, 100vw"
            alt="Healthy Bowl"
            width={1024}
            height={1536}
            decoding="async"
            className="absolute inset-0 w-full h-full object-cover"
          />

          {/* Dark Overlay */}

          <div className="absolute inset-0 bg-black/15"></div>

          {/* Logo */}

          <div className="absolute top-10 left-10 flex items-center gap-3 z-10">

            <img
              src={Logo}
              alt="Logo"
              width={40}
              height={40}
              decoding="async"
              className="w-10 h-10 object-contain"
            />

            <h1 className="text-3xl font-bold italic text-white">
              Vitals & Vitality
            </h1>

          </div>

          {/* Glass Quote Card */}

          <div className="absolute bottom-8 left-8 right-8 z-10">

            <div className="rounded-3xl bg-white/20 backdrop-blur-xl border border-white/20 p-8 shadow-2xl">

              <h3 className="text-3xl italic font-bold text-green-300">
                "Health is the greatest wealth."
              </h3>

              <p className="mt-5 text-white/80 leading-7">
                Your daily choices are the ink in your journal.
                Let's make every page vibrant.
              </p>

            </div>

          </div>

        </div>

        {/* ================= RIGHT PANEL ================= */}

        <div className="flex-1 p-10 md:p-14 lg:p-16 overflow-y-auto">

          <ProgressBar step={4} />

          <h1 className="mt-10 text-6xl font-extrabold leading-tight">
            Your Journey
            <br />

            <span className="text-green-700 italic">
              Starts Now
            </span>

          </h1>

          <p className="mt-5 text-gray-500 text-lg leading-8 max-w-xl">
            We've crunched the numbers and curated your path.
            Here is your personalized nutritional blueprint for
            sustainable growth.
          </p>

          {/* Step 4 Cards */}

          <div className="mt-12">
            <SummarySection userData={userData} />
          </div>

          {errorFields.length > 0 && (
            <section
              aria-labelledby="onboarding-validation-title"
              role="alert"
              className="mt-8 rounded-2xl border border-red-200 bg-red-50 p-5 text-red-900"
            >
              <h2 id="onboarding-validation-title" className="font-bold">
                Review your information before continuing
              </h2>
              <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
                {errorFields.map((field) => <li key={field}>{errors[field]}</li>)}
              </ul>
              <div className="mt-4 flex flex-wrap gap-3">
                {needsProfileReview && (
                  <button
                    type="button"
                    onClick={() => onEditStep(1)}
                    className="rounded-full border border-red-300 px-4 py-2 text-sm font-semibold hover:bg-red-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-red-200"
                  >
                    Review profile details
                  </button>
                )}
                {needsLifestyleReview && (
                  <button
                    type="button"
                    onClick={() => onEditStep(3)}
                    className="rounded-full border border-red-300 px-4 py-2 text-sm font-semibold hover:bg-red-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-red-200"
                  >
                    Review lifestyle details
                  </button>
                )}
              </div>
            </section>
          )}

          <div className="mt-10">
            <button
              type="button"
              onClick={handleGoDashboard}
              className="w-full rounded-full bg-linear-to-r from-[#038935] to-[#7FD37D] px-8 py-4 text-lg font-semibold text-white shadow-lg transition hover:scale-[1.02]"
            >
              Go to Dashboard →
            </button>
            <p className="mt-3 text-center text-sm text-gray-500">
              You can adjust these targets anytime in your profile settings.
            </p>
          </div>

        </div>

      </div>
    </div>
  );
}
