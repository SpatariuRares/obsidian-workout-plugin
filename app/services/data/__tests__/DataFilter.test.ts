import {
  DataFilter,
  DataFilterParams,
} from "@app/services/data/DataFilter";
import {
  WorkoutLogData,
  WorkoutProtocol,
} from "@app/types/WorkoutLogData";
import { EmbeddedChartParams } from "@app/features/charts/types";
import { ExerciseMatchUtils } from "@app/utils/exercise/ExerciseMatchUtils";
import { TFile } from "obsidian";

// Mock utility functions to isolate DataFilter logic for more complex tests
jest.mock("@app/utils/exercise/ExerciseMatchUtils", () => ({
  ExerciseMatchUtils: {
    findExerciseMatches: jest.fn(),
    determineExerciseFilterStrategy: jest.fn(),
    filterLogDataByExercise: jest.fn(),
  },
}));

const mockLogData: WorkoutLogData[] = [
  {
    date: "2024-01-01",
    exercise: "Squat",
    reps: 5,
    weight: 100,
    volume: 1500,
    origine: "[[Strength Training]]",
  },
  {
    date: "2024-01-15",
    exercise: "Bench Press",
    reps: 5,
    weight: 80,
    volume: 1200,
    origine: "[[Strength Training]]",
  },
  {
    date: "2024-02-01",
    exercise: "Deadlift",
    reps: 5,
    weight: 120,
    volume: 600,
    workout: "Full Body Workout",
  },
  {
    date: "2024-02-10",
    exercise: "Squat",
    reps: 6,
    weight: 105,
    volume: 1890,
    workout: "Leg Day",
  },
  {
    date: "2024-02-12",
    exercise: "   SQUAT   ",
    reps: 6,
    weight: 105,
    volume: 1890,
    workout: "Leg Day",
  },
];

// Mock data with protocol field for protocol filtering tests
const mockLogDataWithProtocol: WorkoutLogData[] = [
  {
    date: "2024-01-01",
    exercise: "Squat",
    reps: 5,
    weight: 100,
    volume: 1500,
    origine: "[[Strength Training]]",
    protocol: WorkoutProtocol.STANDARD,
  },
  {
    date: "2024-01-15",
    exercise: "Bench Press",
    reps: 5,
    weight: 80,
    volume: 1200,
    origine: "[[Strength Training]]",
    protocol: WorkoutProtocol.DROP_SET,
  },
  {
    date: "2024-02-01",
    exercise: "Deadlift",
    reps: 5,
    weight: 120,
    volume: 600,
    workout: "Full Body Workout",
    protocol: WorkoutProtocol.MYO_REPS,
  },
  {
    date: "2024-02-10",
    exercise: "Squat",
    reps: 6,
    weight: 105,
    volume: 1890,
    workout: "Leg Day",
    protocol: WorkoutProtocol.REST_PAUSE,
  },
  {
    date: "2024-02-12",
    exercise: "Squat",
    reps: 8,
    weight: 90,
    volume: 720,
    workout: "Leg Day",
    protocol: WorkoutProtocol.DROP_SET,
  },
  {
    date: "2024-02-15",
    exercise: "Overhead Press",
    reps: 10,
    weight: 50,
    volume: 500,
    workout: "Upper Body",
    // No protocol set - should default to STANDARD
  },
];

describe("DataFilter", () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  describe("filterData", () => {
    it("should return all data when no filters are provided", () => {
      const params: Partial<EmbeddedChartParams> = {};
      const result = DataFilter.filterData(
        mockLogData,
        params as EmbeddedChartParams,
      );
      expect(result.filteredData).toHaveLength(mockLogData.length);
      expect(result.filterMethodUsed).toBe("none");
    });

    it("should return empty array if logData is null or empty", () => {
      const params: Partial<EmbeddedChartParams> = {};
      expect(
        DataFilter.filterData([], params as EmbeddedChartParams)
          .filteredData,
      ).toHaveLength(0);
      expect(
        DataFilter.filterData(
          null as unknown as WorkoutLogData[],
          params as EmbeddedChartParams,
        ).filteredData,
      ).toHaveLength(0);
    });

    describe("Workout Filtering", () => {
      it("should filter by workout name using the CONSTANTS.WORKOUT.LABELS.COMMON.TYPES.WORKOUT field", () => {
        const params: Partial<EmbeddedChartParams> = {
          workout: "Leg Day",
        };
        const result = DataFilter.filterData(
          mockLogData,
          params as EmbeddedChartParams,
        );
        expect(result.filteredData).toHaveLength(2);
        expect(result.filteredData[0].workout).toBe("Leg Day");
        expect(result.filteredData[1].workout).toBe("Leg Day");
        expect(result.titlePrefix).toBe("Leg Day");
        expect(result.filterMethodUsed).toBe(
          'campo Origine:: "Leg Day"',
        );
      });

      it('should filter by workout name using the "origine" field and handle wiki links', () => {
        const params: Partial<EmbeddedChartParams> = {
          workout: "Strength Training",
        };
        const result = DataFilter.filterData(
          mockLogData,
          params as EmbeddedChartParams,
        );
        expect(result.filteredData).toHaveLength(2);
        expect(result.filteredData[0].origine).toBe(
          "[[Strength Training]]",
        );
        expect(result.filterMethodUsed).toContain(
          "Strength Training",
        );
      });

      it("matches a filter written as a wiki link or in quotes", () => {
        for (const workout of ["[[Leg Day]]", '"Leg Day"']) {
          const result = DataFilter.filterData(mockLogData, { workout });
          expect(result.filteredData).toHaveLength(2);
          expect(
            result.filteredData.every((d) => d.workout === "Leg Day"),
          ).toBe(true);
        }
      });

      it("should be case-insensitive and trim whitespace for workout filtering", () => {
        const params: Partial<EmbeddedChartParams> = {
          workout: "  full body workout  ",
        };
        const result = DataFilter.filterData(
          mockLogData,
          params as EmbeddedChartParams,
        );
        expect(result.filteredData).toHaveLength(1);
        expect(result.filteredData[0].exercise).toBe("Deadlift");
      });

      it("keeps the loose name rule for an explicit workout, whatever the sets' workout note ids", () => {
        const sets: WorkoutLogData[] = [
          { ...mockLogData[0], workout: "Day 1", workoutId: "old" },
          { ...mockLogData[0], workout: "Day 1", workoutId: "new" },
          { ...mockLogData[0], workout: "[[Day 1 B]]" },
          { ...mockLogData[0], workout: "Day 2", workoutId: "new" },
        ];

        const result = DataFilter.filterData(sets, { workout: "day 1" });

        expect(result.filteredData.map((s) => s.workout)).toEqual([
          "Day 1",
          "Day 1",
          "[[Day 1 B]]",
        ]);
      });
    });

    describe("Exercise Filtering (Exact Match)", () => {
      it("should filter by exercise name with exactMatch: true", () => {
        const params: Partial<EmbeddedChartParams> = {
          exercise: "Bench Press",
          exactMatch: true,
        };
        const result = DataFilter.filterData(
          mockLogData,
          params as EmbeddedChartParams,
        );
        expect(result.filteredData).toHaveLength(1);
        expect(result.filteredData[0].exercise).toBe("Bench Press");
        expect(result.titlePrefix).toBe("Bench Press");
        expect(result.filterMethodUsed).toBe(
          'exact match on exercise field: "Bench Press"',
        );
      });

      it("should be case-insensitive and trim whitespace for exact exercise filtering", () => {
        const params: Partial<EmbeddedChartParams> = {
          exercise: "   squat   ",
          exactMatch: true,
        };
        const result = DataFilter.filterData(
          mockLogData,
          params as EmbeddedChartParams,
        );
        // It will match 'Squat' and '   SQUAT   '
        expect(result.filteredData).toHaveLength(3);
        expect(result.filterMethodUsed).toContain("exact match");
      });

      it("should return no results if exact exercise not found", () => {
        const params: Partial<EmbeddedChartParams> = {
          exercise: "Non-existent",
          exactMatch: true,
        };
        const result = DataFilter.filterData(
          mockLogData,
          params as EmbeddedChartParams,
        );
        expect(result.filteredData).toHaveLength(0);
      });
    });

    describe("Combined Filtering (AND logic)", () => {
      it("should filter by both workout and exercise (exact)", () => {
        const params: Partial<EmbeddedChartParams> = {
          workout: "Leg Day",
          exercise: "Squat",
          exactMatch: true,
        };
        const result = DataFilter.filterData(
          mockLogData,
          params as EmbeddedChartParams,
        );
        expect(result.filteredData).toHaveLength(2);
        expect(result.filteredData[0].exercise).toBe("Squat");
        expect(result.filteredData[1].exercise).toBe("   SQUAT   ");
        expect(result.filterMethodUsed).toBe(
          'campo Origine:: "Leg Day" + exact match on exercise field: "Squat"',
        );
      });

      it("should return empty if workout matches but exercise does not", () => {
        const params: Partial<EmbeddedChartParams> = {
          workout: "Leg Day",
          exercise: "Bench Press",
          exactMatch: true,
        };
        const result = DataFilter.filterData(
          mockLogData,
          params as EmbeddedChartParams,
        );
        expect(result.filteredData).toHaveLength(0);
      });

      it("should return empty if workout does not exist", () => {
        const params: Partial<EmbeddedChartParams> = {
          workout: "Non-existent Day",
          exercise: "Squat",
          exactMatch: true,
        };
        const result = DataFilter.filterData(
          mockLogData,
          params as EmbeddedChartParams,
        );
        expect(result.filteredData).toHaveLength(0);
        expect(result.filterMethodUsed).toBe(
          "No data found for workout",
        );
      });
    });

    describe("Fuzzy Exercise Filtering (Mocked)", () => {
      const mockFindExerciseMatches =
        ExerciseMatchUtils.findExerciseMatches as jest.MockedFunction<
          typeof ExerciseMatchUtils.findExerciseMatches
        >;
      const mockDetermineExerciseFilterStrategy =
        ExerciseMatchUtils.determineExerciseFilterStrategy as jest.MockedFunction<
          typeof ExerciseMatchUtils.determineExerciseFilterStrategy
        >;
      const mockFilterLogDataByExercise =
        ExerciseMatchUtils.filterLogDataByExercise as jest.MockedFunction<
          typeof ExerciseMatchUtils.filterLogDataByExercise
        >;

      it("should call fuzzy matching utilities when exactMatch is false", () => {
        const params: Partial<EmbeddedChartParams> = {
          exercise: "sqwat",
        };

        // Setup mocks
        const mockMatchesResult = {
          allExercisePathsAndScores: new Map([["Squat", 90]]),
        };
        const mockStrategy = {
          bestStrategy: "exercise_field" as const,
          bestPathKey: "Squat",
        };
        const filteredByUtil = [mockLogData[0]];

        mockFindExerciseMatches.mockReturnValue(mockMatchesResult);
        mockDetermineExerciseFilterStrategy.mockReturnValue(
          mockStrategy,
        );
        mockFilterLogDataByExercise.mockReturnValue(filteredByUtil);

        const result = DataFilter.filterData(
          mockLogData,
          params as EmbeddedChartParams,
        );

        expect(mockFindExerciseMatches).toHaveBeenCalledWith(
          mockLogData,
          "sqwat",
        );
        expect(
          mockDetermineExerciseFilterStrategy,
        ).toHaveBeenCalled();
        expect(mockFilterLogDataByExercise).toHaveBeenCalledWith(
          mockLogData,
          "exercise_field",
          "Squat",
        );
        expect(result.filteredData).toEqual(filteredByUtil);
        expect(result.filterMethodUsed).toBe(
          'Exercise field:: "Squat" (score: 90)',
        );
      });

      it("should handle no match found", () => {
        const params: Partial<EmbeddedChartParams> = {
          exercise: "nonexistent",
        };
        const mockMatchesResult = {
          allExercisePathsAndScores: new Map(),
        };
        const mockStrategy = {
          bestStrategy: "none",
          bestPathKey: "",
        };

        mockFindExerciseMatches.mockReturnValue(mockMatchesResult);
        mockDetermineExerciseFilterStrategy.mockReturnValue(
          mockStrategy,
        );
        mockFilterLogDataByExercise.mockReturnValue([]);

        const result = DataFilter.filterData(
          mockLogData,
          params as EmbeddedChartParams,
        );

        expect(result.filteredData).toHaveLength(0);
        expect(result.filterMethodUsed).toBe("No match found");
      });
    });

    describe("Protocol Filtering", () => {
      it("should filter by single protocol string", () => {
        const params: DataFilterParams = {
          protocol: "drop_set",
        };
        const result = DataFilter.filterData(
          mockLogDataWithProtocol,
          params,
        );
        expect(result.filteredData).toHaveLength(2);
        expect(result.filteredData[0].protocol).toBe(
          WorkoutProtocol.DROP_SET,
        );
        expect(result.filteredData[1].protocol).toBe(
          WorkoutProtocol.DROP_SET,
        );
        expect(result.filterMethodUsed).toBe("protocol: [drop_set]");
      });

      it("should filter by array of protocols (OR logic)", () => {
        const params: DataFilterParams = {
          protocol: ["drop_set", "myo_reps"],
        };
        const result = DataFilter.filterData(
          mockLogDataWithProtocol,
          params,
        );
        expect(result.filteredData).toHaveLength(3);
        const protocols = result.filteredData.map((d) => d.protocol);
        expect(protocols).toContain(WorkoutProtocol.DROP_SET);
        expect(protocols).toContain(WorkoutProtocol.MYO_REPS);
        expect(result.filterMethodUsed).toBe(
          "protocol: [drop_set, myo_reps]",
        );
      });

      it("should be case-insensitive for protocol filtering", () => {
        const params: DataFilterParams = {
          protocol: "DROP_SET",
        };
        const result = DataFilter.filterData(
          mockLogDataWithProtocol,
          params,
        );
        expect(result.filteredData).toHaveLength(2);
        expect(result.filterMethodUsed).toBe("protocol: [drop_set]");
      });

      it("should filter entries without protocol as STANDARD", () => {
        const params: DataFilterParams = {
          protocol: "standard",
        };
        const result = DataFilter.filterData(
          mockLogDataWithProtocol,
          params,
        );
        // Should include the entry with explicit STANDARD and the entry without protocol
        expect(result.filteredData).toHaveLength(2);
      });

      it("should combine protocol filter with exercise filter (AND logic)", () => {
        const params: DataFilterParams = {
          exercise: "Squat",
          exactMatch: true,
          protocol: "drop_set",
        };
        const result = DataFilter.filterData(
          mockLogDataWithProtocol,
          params,
        );
        expect(result.filteredData).toHaveLength(1);
        expect(result.filteredData[0].exercise).toBe("Squat");
        expect(result.filteredData[0].protocol).toBe(
          WorkoutProtocol.DROP_SET,
        );
        expect(result.filterMethodUsed).toContain("exact match");
        expect(result.filterMethodUsed).toContain("protocol");
      });

      it("should combine protocol filter with workout filter (AND logic)", () => {
        const params: DataFilterParams = {
          workout: "Leg Day",
          protocol: ["drop_set", "rest_pause"],
        };
        const result = DataFilter.filterData(
          mockLogDataWithProtocol,
          params,
        );
        expect(result.filteredData).toHaveLength(2);
        expect(
          result.filteredData.every((d) => d.workout === "Leg Day"),
        ).toBe(true);
        expect(result.filterMethodUsed).toContain("Leg Day");
        expect(result.filterMethodUsed).toContain("protocol");
      });

      it("should return empty array when protocol filter matches nothing", () => {
        const params: DataFilterParams = {
          protocol: "superset",
        };
        const result = DataFilter.filterData(
          mockLogDataWithProtocol,
          params,
        );
        expect(result.filteredData).toHaveLength(0);
      });

      it("should ignore empty protocol filter", () => {
        const params: DataFilterParams = {
          protocol: "",
        };
        const result = DataFilter.filterData(
          mockLogDataWithProtocol,
          params,
        );
        expect(result.filteredData).toHaveLength(
          mockLogDataWithProtocol.length,
        );
        expect(result.filterMethodUsed).toBe("none");
      });

      it("should ignore empty protocol array filter", () => {
        const params: DataFilterParams = {
          protocol: [],
        };
        const result = DataFilter.filterData(
          mockLogDataWithProtocol,
          params,
        );
        expect(result.filteredData).toHaveLength(
          mockLogDataWithProtocol.length,
        );
        expect(result.filterMethodUsed).toBe("none");
      });
    });

    describe("Date Range Filtering", () => {
      it("should filter by dateRange", () => {
        jest.useFakeTimers();
        jest.setSystemTime(new Date("2024-02-15T12:00:00"));

        try {
          const result = DataFilter.filterData(mockLogData, {
            dateRange: 7,
          });

          expect(result.filteredData).toHaveLength(2);
          expect(result.filteredData.map((log) => log.date)).toEqual([
            "2024-02-10",
            "2024-02-12",
          ]);
          expect(result.filterMethodUsed).toBe(
            "dateRange: last 7 days",
          );
        } finally {
          jest.useRealTimers();
        }
      });

      it("should combine dateRange with protocol filter", () => {
        jest.useFakeTimers();
        jest.setSystemTime(new Date("2024-02-15T12:00:00"));

        try {
          const result = DataFilter.filterData(
            mockLogDataWithProtocol,
            {
              dateRange: 7,
              protocol: "drop_set",
            },
          );

          expect(result.filteredData).toHaveLength(1);
          expect(result.filteredData[0].date).toBe("2024-02-12");
          expect(result.filterMethodUsed).toContain("protocol");
          expect(result.filterMethodUsed).toContain("dateRange");
        } finally {
          jest.useRealTimers();
        }
      });
    });
  });

  describe("filterRows", () => {
    it("should return the same filtered rows as filterData without UI metadata", () => {
      const params: DataFilterParams = {
        workout: "Leg Day",
        protocol: "drop_set",
      };

      const rows = DataFilter.filterRows(mockLogDataWithProtocol, params);
      const result = DataFilter.filterData(
        mockLogDataWithProtocol,
        params,
      );

      expect(rows).toEqual(result.filteredData);
      expect(rows).toHaveLength(1);
      expect(rows[0].exercise).toBe("Squat");
    });
  });

  describe("dateRange", () => {
    const daysAgo = (n: number) => {
      const d = new Date();
      d.setDate(d.getDate() - n);
      d.setHours(9, 0, 0, 0);
      return d.toISOString();
    };
    const logs = [
      { date: daysAgo(1), exercise: "Squat" },
      { date: daysAgo(3), exercise: "Bench" },
      { date: daysAgo(20), exercise: "Deadlift" },
    ].map((l) => ({ ...l, reps: 5, weight: 100, volume: 500 })) as WorkoutLogData[];

    it("keeps only logs within dateRange days, including the boundary day", () => {
      expect(
        DataFilter.filterData(logs, { dateRange: 3 }).filteredData.map(
          (l) => l.exercise,
        ),
      ).toEqual(["Squat", "Bench"]);
    });

    it("does not filter by date with dateRange 0", () => {
      expect(
        DataFilter.filterData(logs, { dateRange: 0 }).filteredData,
      ).toHaveLength(3);
    });
  });
});
