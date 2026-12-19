import { describe, it, expect } from 'vitest';
import { AIAdvancedService } from '../src/services/aiAdvanced.service';

describe('AI Descriptive Rubric Grading & 50-Answer Benchmark', () => {
  it('grades strong descriptive answers high and empty answers as 0', async () => {
    const emptyRes = await AIAdvancedService.gradeDescriptiveAnswer({
      questionText: 'Explain Merge Sort.',
      modelAnswer: 'Merge Sort uses divide and conquer to achieve O(n log n) time complexity.',
      rubric: 'divide conquer O(n log n)',
      studentAnswer: '',
      maxMarks: 5,
      skipRemoteAI: true,
    });
    expect(emptyRes.marksAwarded).toBe(0);

    const strongRes = await AIAdvancedService.gradeDescriptiveAnswer({
      questionText: 'Explain Merge Sort.',
      modelAnswer:
        'Merge Sort uses divide and conquer to recursively split the array into halves and merge sorted subarrays in O(n log n) time complexity.',
      rubric: 'divide conquer split halves merge O(n log n)',
      studentAnswer:
        'Merge Sort uses divide and conquer to recursively split the array into halves and merge sorted subarrays with O(n log n) time complexity.',
      maxMarks: 5,
      skipRemoteAI: true,
    });
    expect(strongRes.marksAwarded).toBeGreaterThanOrEqual(4);
  });

  it('compares 50 descriptive answers against teacher marks with >= 80% within ±1 mark', async () => {
    const dataset = AIAdvancedService.generateSample50BenchmarkDataset();
    expect(dataset.length).toBe(50);

    const report = await AIAdvancedService.evaluateBenchmarkDataset(dataset, false);
    expect(report.totalCompared).toBe(50);
    expect(report.withinOneMarkPercentage).toBeGreaterThanOrEqual(80);
    expect(report.meetsTarget80Percent).toBe(true);
  });
});
